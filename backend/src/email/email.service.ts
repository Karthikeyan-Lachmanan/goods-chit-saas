import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Queue, Worker, type ConnectionOptions } from 'bullmq';
import { APP_CONFIG, AppConfig } from '../config/configuration';
import { PrismaService } from '../database/prisma.service';
import { EMAIL_PROVIDER, EmailProvider } from './providers';
import type { LayoutData, RenderedEmail } from './templates/layout';
import { renderOtpEmail } from './templates/otp.template';
import { renderPasswordResetEmail } from './templates/password-reset.template';

export type EmailLayout = Omit<LayoutData, 'preheader'>;

export type EmailJob =
  | {
      kind: 'otp';
      to: string;
      layout: EmailLayout;
      customerName: string;
      otp: string;
      expiryMinutes: number;
      track: { tenantId: string; challengeId: string; customerId: string };
    }
  | {
      kind: 'password_reset';
      to: string;
      layout: EmailLayout;
      recipientName: string;
      resetUrl: string;
      expiryMinutes: number;
      reference: string;
    };

export type DispatchResult = 'queued' | 'sent' | 'failed';

const QUEUE_NAME = 'email';
const ATTEMPTS = 4;

function redisConnection(url: string): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

/**
 * Central email service (one provider for every tenant, spec 4.3).
 *
 * Delivery is asynchronous through BullMQ (retries with exponential backoff,
 * job id = idempotency key so a challenge is never emailed twice). Jobs that
 * carry secrets (OTP codes, reset links) are removed from Redis on completion
 * and on final failure. Delivery outcome is recorded on the OTP challenge; a
 * provider failure can only ever mark delivery FAILED - it never verifies anyone.
 */
@Injectable()
export class EmailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailService.name);
  private queue?: Queue<EmailJob>;
  private worker?: Worker<EmailJob>;

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    if (this.config.email.delivery !== 'queue') return;
    const connection = redisConnection(this.config.redisUrl);
    this.queue = new Queue<EmailJob>(QUEUE_NAME, { connection });
    this.worker = new Worker<EmailJob>(QUEUE_NAME, (job) => this.deliver(job.data), { connection, concurrency: 5 });
    this.worker.on('failed', (job: Job<EmailJob> | undefined, err) => {
      if (!job) return;
      this.logger.warn({ ref: reference(job.data), attempt: job.attemptsMade, err: err.message }, 'Email delivery attempt failed');
      if (job.attemptsMade >= (job.opts.attempts ?? 1)) void this.onFinalFailure(job.data);
    });
    this.worker.on('error', (err) => this.logger.error({ err: err.message }, 'Email worker error'));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }

  render(job: EmailJob): RenderedEmail {
    switch (job.kind) {
      case 'otp':
        return renderOtpEmail({ ...job.layout, preheader: '', customerName: job.customerName, otp: job.otp, expiryMinutes: job.expiryMinutes });
      case 'password_reset':
        return renderPasswordResetEmail({ ...job.layout, preheader: '', recipientName: job.recipientName, resetUrl: job.resetUrl, expiryMinutes: job.expiryMinutes });
    }
  }

  /** Hands an email to the background queue (or sends inline). Never throws. */
  async dispatch(job: EmailJob): Promise<DispatchResult> {
    if (this.config.email.delivery === 'inline' || !this.queue) {
      try {
        await this.deliver(job);
        return 'sent';
      } catch (err) {
        this.logger.warn({ ref: reference(job), err: (err as Error).message }, 'Email delivery failed');
        await this.onFinalFailure(job);
        return 'failed';
      }
    }
    try {
      await this.queue.add('send', job, {
        jobId: reference(job),
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: true,
      });
      return 'queued';
    } catch (err) {
      this.logger.error({ ref: reference(job), err: (err as Error).message }, 'Could not enqueue email');
      await this.onFinalFailure(job);
      return 'failed';
    }
  }

  /** Renders and sends one email. Throws on provider failure (so the queue retries). */
  private async deliver(job: EmailJob): Promise<void> {
    const rendered = this.render(job);
    await this.provider.send(
      { to: job.to, subject: rendered.subject, html: rendered.html, text: rendered.text, reference: reference(job) },
      { name: this.config.email.fromName, address: this.config.email.fromAddress },
    );
    if (job.kind === 'otp') await this.recordOtpDelivery(job, true);
  }

  private async onFinalFailure(job: EmailJob): Promise<void> {
    try {
      if (job.kind === 'otp') await this.recordOtpDelivery(job, false);
    } catch (err) {
      this.logger.error({ ref: reference(job), err: (err as Error).message }, 'Could not record email failure');
    }
  }

  private async recordOtpDelivery(job: Extract<EmailJob, { kind: 'otp' }>, ok: boolean): Promise<void> {
    const { tenantId, challengeId, customerId } = job.track;
    await this.prisma.withTenant(tenantId, async (tx) => {
      await tx.customerVerificationChallenge.updateMany({
        where: { id: challengeId },
        data: { deliveryStatus: ok ? 'SENT' : 'FAILED' },
      });
      await tx.customerVerificationLog.create({
        data: { tenantId, customerId, email: job.to, eventType: ok ? 'OTP_SENT' : 'OTP_SEND_FAILED', eventStatus: ok ? 'SUCCESS' : 'FAILURE' },
      });
    });
  }
}

function reference(job: EmailJob): string {
  return job.kind === 'otp' ? `otp-${job.track.challengeId}` : job.reference;
}
