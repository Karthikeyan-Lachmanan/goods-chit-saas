import { BadRequestException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CustomerStatus, VerificationEvent } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { generateOtp, hashOtp, otpMatches } from '../../common/utils/otp';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService, Tx } from '../../database/prisma.service';
import { DispatchResult, EmailService } from '../../email/email.service';
import { AuditService } from '../audit-logs/audit.service';
import { TenantBrandingService } from '../tenant-settings/tenant-branding.service';

export type OtpIssueResult = { delivery: DispatchResult; challengeId: string; expiresAt: Date };

interface Customerish {
  id: string;
  name: string;
  email: string;
}

const HOUR = 3_600_000;

class OtpRateLimitedException extends HttpException {
  constructor(message: string, code: string, retryAfterSeconds: number) {
    super({ message, code, details: { retryAfterSeconds } }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

/**
 * Email OTP challenges (spec 4.3): 6-digit CSPRNG codes, HMAC-stored, 5 minute
 * expiry, 60 s resend cooldown, max 5 attempts per challenge, a new challenge
 * invalidates previous ones, rate limits by email / IP / tenant, and every
 * outcome is recorded in customer_verification_logs. Codes are never returned
 * by the API or written to logs.
 */
@Injectable()
export class CustomerVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly branding: TenantBrandingService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Issues a new challenge and dispatches the email. Throws 429 when rate limited. */
  async issue(tenantId: string, customer: Customerish, ip: string | null): Promise<OtpIssueResult> {
    const { otp: policy } = this.config;
    const otp = generateOtp(policy.length);
    const challengeId = randomUUID();
    const expiresAt = new Date(Date.now() + policy.ttlSeconds * 1000);

    const outcome = await this.prisma.withTenant(tenantId, async (tx) => {
      const limited = await this.checkLimits(tx, customer, ip);
      if (limited) {
        await this.log(tx, tenantId, customer.id, customer.email, 'OTP_RATE_LIMITED', 'BLOCKED', ip);
        return { limited } as const;
      }
      await tx.customerVerificationChallenge.updateMany({
        where: { customerId: customer.id, status: 'ACTIVE' },
        data: { status: 'INVALIDATED' },
      });
      await tx.customerVerificationChallenge.create({
        data: {
          id: challengeId,
          tenantId,
          customerId: customer.id,
          email: customer.email,
          otpHash: hashOtp(policy.hmacSecret, challengeId, otp),
          expiresAt,
        },
      });
      await this.log(tx, tenantId, customer.id, customer.email, 'OTP_ISSUED', 'SUCCESS', ip);
      return { branding: await this.branding.load(tenantId, tx) } as const;
    });

    if ('limited' in outcome && outcome.limited) {
      const { message, code, retryAfterSeconds } = outcome.limited;
      throw new OtpRateLimitedException(message, code, retryAfterSeconds);
    }
    if (!('branding' in outcome)) throw new Error('unreachable');

    // Dispatched after commit so the worker always finds the challenge.
    const delivery = await this.email.dispatch({
      kind: 'otp',
      to: customer.email,
      layout: this.branding.emailLayout(outcome.branding),
      customerName: customer.name,
      otp,
      expiryMinutes: Math.round(policy.ttlSeconds / 60),
      track: { tenantId, challengeId, customerId: customer.id },
    });
    return { delivery, challengeId, expiresAt };
  }

  /**
   * Checks a code. On success marks the email verified and, for a registration
   * awaiting verification, advances the account (to approval or active).
   */
  async verify(tenantId: string, rawEmail: string, otp: string, ip: string | null): Promise<{ customerId: string; status: CustomerStatus }> {
    const email = rawEmail.trim().toLowerCase();
    const { otp: policy } = this.config;

    const result = await this.prisma.withTenant(tenantId, async (tx) => {
      const customer = await tx.customer.findUnique({ where: { tenantId_email: { tenantId, email } } });
      const challenge = customer
        ? await tx.customerVerificationChallenge.findFirst({
            where: { customerId: customer.id, status: 'ACTIVE' },
            orderBy: { createdAt: 'desc' },
          })
        : null;
      if (!customer || !challenge) {
        await this.log(tx, tenantId, customer?.id ?? null, email, 'OTP_FAILED', 'NO_ACTIVE_CHALLENGE', ip);
        return { error: 'otp_invalid' as const };
      }
      if (challenge.expiresAt <= new Date()) {
        await tx.customerVerificationChallenge.update({ where: { id: challenge.id }, data: { status: 'INVALIDATED' } });
        await this.log(tx, tenantId, customer.id, email, 'OTP_EXPIRED', 'FAILURE', ip);
        return { error: 'otp_expired' as const };
      }
      // Consume an attempt atomically, so parallel guesses can never exceed the limit.
      const consumed = await tx.customerVerificationChallenge.updateMany({
        where: { id: challenge.id, status: 'ACTIVE', attemptCount: { lt: policy.maxAttempts } },
        data: { attemptCount: { increment: 1 } },
      });
      if (consumed.count !== 1) {
        await tx.customerVerificationChallenge.updateMany({ where: { id: challenge.id, status: 'ACTIVE' }, data: { status: 'LOCKED' } });
        await this.log(tx, tenantId, customer.id, email, 'OTP_LOCKED', 'FAILURE', ip);
        return { error: 'otp_locked' as const };
      }
      const attemptsUsed = challenge.attemptCount + 1;

      if (!otpMatches(policy.hmacSecret, challenge.id, otp, challenge.otpHash)) {
        const remaining = policy.maxAttempts - attemptsUsed;
        if (remaining <= 0) {
          await tx.customerVerificationChallenge.update({ where: { id: challenge.id }, data: { status: 'LOCKED' } });
          await this.log(tx, tenantId, customer.id, email, 'OTP_LOCKED', 'FAILURE', ip);
          return { error: 'otp_locked' as const };
        }
        await this.log(tx, tenantId, customer.id, email, 'OTP_FAILED', 'FAILURE', ip);
        return { error: 'otp_invalid' as const, remaining };
      }

      const now = new Date();
      const won = await tx.customerVerificationChallenge.updateMany({
        where: { id: challenge.id, status: 'ACTIVE' },
        data: { status: 'VERIFIED', verifiedAt: now },
      });
      if (won.count !== 1) return { error: 'otp_invalid' as const };

      const settings = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { requireCustomerApproval: true } });
      const nextStatus: CustomerStatus =
        customer.status === 'PENDING_VERIFICATION' ? (settings?.requireCustomerApproval ? 'PENDING_APPROVAL' : 'ACTIVE') : customer.status;
      await tx.customer.update({ where: { id: customer.id }, data: { emailVerifiedAt: now, status: nextStatus } });
      await this.log(tx, tenantId, customer.id, email, 'OTP_VERIFIED', 'SUCCESS', ip);
      await this.audit.tenant(tx, tenantId, {
        actorId: customer.id, action: 'customer.email_verified', entityType: 'customer', entityId: customer.id,
        oldValues: { status: customer.status }, newValues: { status: nextStatus }, ipAddress: ip,
      });
      return { customerId: customer.id, status: nextStatus };
    });

    if ('error' in result) {
      const messages = {
        otp_invalid: 'That code is not correct.',
        otp_expired: 'That code has expired. Request a new one.',
        otp_locked: 'Too many incorrect attempts. Request a new code.',
      } as const;
      throw new BadRequestException({
        message: messages[result.error!],
        code: result.error,
        ...('remaining' in result ? { details: { attemptsRemaining: result.remaining } } : {}),
      });
    }
    return result;
  }

  private async checkLimits(tx: Tx, customer: Customerish, ip: string | null) {
    const { otp: policy } = this.config;
    const latest = await tx.customerVerificationChallenge.findFirst({
      where: { customerId: customer.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (latest) {
      const waitMs = latest.createdAt.getTime() + policy.resendCooldownSeconds * 1000 - Date.now();
      if (waitMs > 0) {
        const s = Math.ceil(waitMs / 1000);
        return { code: 'otp_cooldown', message: `Please wait ${s} seconds before requesting another code.`, retryAfterSeconds: s };
      }
    }
    const since = new Date(Date.now() - HOUR);
    const issued = (extra: object) => tx.customerVerificationLog.count({ where: { eventType: 'OTP_ISSUED', createdAt: { gte: since }, ...extra } });
    const tooMany = { code: 'otp_rate_limited', message: 'Too many verification codes requested. Please try again later.', retryAfterSeconds: 3600 };
    if ((await issued({ email: customer.email })) >= policy.maxPerEmailPerHour) return tooMany;
    if (ip && (await issued({ ipAddress: ip })) >= policy.maxPerIpPerHour) return tooMany;
    // RLS scopes this count to the current tenant.
    if ((await issued({})) >= policy.maxPerTenantPerHour) return tooMany;
    return null;
  }

  async log(tx: Tx, tenantId: string, customerId: string | null, email: string, eventType: VerificationEvent, eventStatus: string, ip: string | null) {
    await tx.customerVerificationLog.create({
      data: { tenantId, customerId, email, eventType, eventStatus, ipAddress: ip?.slice(0, 64) ?? null },
    });
  }
}
