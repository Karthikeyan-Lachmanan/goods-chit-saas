import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { ResolvedTenant } from '../../common/types/request-context';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../database/prisma.service';
import { EmailService, type EmailLayout } from '../../email/email.service';
import { AuditService } from '../audit-logs/audit.service';
import { MembershipService } from '../authorization/membership.service';
import { TenantBrandingService } from '../tenant-settings/tenant-branding.service';
import type { AccountType } from './auth.service';
import { PasswordService } from './password.service';

const MAX_REQUESTS_PER_HOUR = 3;
const sha256 = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex');

export interface ResetContext {
  tenant?: ResolvedTenant;
  hostKind?: string;
  /** Origin the link should point at - only ever a verified tenant host or the platform base URL. */
  origin: string;
  ip: string | null;
}

/**
 * Forgot / reset password for staff (global accounts) and customers (tenant
 * accounts). Requests always get the same response; tokens are random, stored
 * hashed, single-use and short-lived; a successful reset signs the account out
 * everywhere.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly memberships: MembershipService,
    private readonly branding: TenantBrandingService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async request(rawEmail: string, type: AccountType, ctx: ResetContext): Promise<void> {
    const email = rawEmail.trim().toLowerCase();
    try {
      if (type === 'customer') await this.requestCustomer(email, ctx);
      else await this.requestStaff(email, ctx);
    } catch (err) {
      // Never reveal anything to the caller; just record it.
      this.logger.warn({ err: (err as Error).message }, 'Password reset request failed');
    }
  }

  async reset(rawToken: string, newPassword: string, type: AccountType, ctx: { tenant?: ResolvedTenant; ip: string | null }): Promise<void> {
    const tokenHash = sha256(rawToken);
    const now = new Date();
    const passwordHash = await this.passwords.hash(newPassword);
    const invalid = () => new BadRequestException({ message: 'This reset link is invalid or has expired. Please request a new one.', code: 'reset_token_invalid' });

    if (type === 'staff') {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.platformPasswordReset.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
        if (claimed.count !== 1) throw invalid();
        const r = await tx.platformPasswordReset.findUniqueOrThrow({ where: { tokenHash } });
        await tx.platformUser.update({ where: { id: r.userId }, data: { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null } });
        await tx.authSession.updateMany({ where: { userId: r.userId, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_reset' } });
        await this.audit.platform({ actorId: r.userId, action: 'auth.password_reset', entityType: 'platform_user', entityId: r.userId, targetTenantId: ctx.tenant?.id, ipAddress: ctx.ip }, tx);
      });
      return;
    }

    if (!ctx.tenant) throw invalid();
    const tenantId = ctx.tenant.id;
    await this.prisma.withTenant(tenantId, async (tx) => {
      const claimed = await tx.customerPasswordReset.updateMany({ where: { tokenHash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
      if (claimed.count !== 1) throw invalid();
      const r = await tx.customerPasswordReset.findUniqueOrThrow({ where: { tokenHash } });
      await tx.customer.update({ where: { id: r.customerId }, data: { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null } });
      await tx.authSession.updateMany({ where: { customerId: r.customerId, revokedAt: null }, data: { revokedAt: now, revokedReason: 'password_reset' } });
      await this.audit.tenant(tx, tenantId, { actorId: r.customerId, action: 'customer.password_reset', entityType: 'customer', entityId: r.customerId, ipAddress: ctx.ip });
    });
  }

  private async requestStaff(email: string, ctx: ResetContext) {
    const user = await this.prisma.platformUser.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') return;
    // Same eligibility as login: members of this tenant, or super admins on the platform host.
    if (ctx.tenant) {
      if (!(await this.memberships.findActive(ctx.tenant.id, user.id))) return;
    } else if (!(ctx.hostKind === 'platform' && user.platformRole === 'SUPER_ADMIN')) {
      return;
    }
    const since = new Date(Date.now() - 3_600_000);
    if ((await this.prisma.platformPasswordReset.count({ where: { userId: user.id, createdAt: { gte: since } } })) >= MAX_REQUESTS_PER_HOUR) return;

    const token = randomBytes(32).toString('base64url');
    const reset = await this.prisma.$transaction(async (tx) => {
      await tx.platformPasswordReset.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      return tx.platformPasswordReset.create({
        data: { userId: user.id, tokenHash: sha256(token), expiresAt: this.expiry(), ipAddress: ctx.ip },
        select: { id: true },
      });
    });
    await this.email.dispatch({
      kind: 'password_reset',
      to: user.email,
      layout: await this.layout(ctx.tenant),
      recipientName: user.name,
      resetUrl: this.link(ctx, 'staff', token),
      expiryMinutes: this.config.passwordResetTtlMinutes,
      reference: `pwreset-${reset.id}`,
    });
  }

  private async requestCustomer(email: string, ctx: ResetContext) {
    const tenant = ctx.tenant;
    if (!tenant || tenant.status !== 'ACTIVE') return;
    const token = randomBytes(32).toString('base64url');
    const prepared = await this.prisma.withTenant(tenant.id, async (tx) => {
      const c = await tx.customer.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
      if (!c || c.status === 'REJECTED' || c.status === 'SUSPENDED') return null;
      const since = new Date(Date.now() - 3_600_000);
      if ((await tx.customerPasswordReset.count({ where: { customerId: c.id, createdAt: { gte: since } } })) >= MAX_REQUESTS_PER_HOUR) return null;
      await tx.customerPasswordReset.updateMany({ where: { customerId: c.id, usedAt: null }, data: { usedAt: new Date() } });
      const r = await tx.customerPasswordReset.create({
        data: { tenantId: tenant.id, customerId: c.id, tokenHash: sha256(token), expiresAt: this.expiry(), ipAddress: ctx.ip },
        select: { id: true },
      });
      return { resetId: r.id, name: c.name, email }; // found by this email
    });
    if (!prepared) return;
    await this.email.dispatch({
      kind: 'password_reset',
      to: prepared.email,
      layout: await this.layout(tenant),
      recipientName: prepared.name,
      resetUrl: this.link(ctx, 'customer', token),
      expiryMinutes: this.config.passwordResetTtlMinutes,
      reference: `pwreset-${prepared.resetId}`,
    });
  }

  private expiry() {
    return new Date(Date.now() + this.config.passwordResetTtlMinutes * 60_000);
  }

  private link(ctx: ResetContext, type: AccountType, token: string) {
    const q = new URLSearchParams({ type, token });
    if (ctx.tenant?.source === 'central-portal') q.set('workspace', ctx.tenant.slug);
    return `${ctx.origin}/reset-password?${q.toString()}`;
  }

  private async layout(tenant?: ResolvedTenant): Promise<EmailLayout> {
    if (tenant) return this.branding.emailLayout(await this.branding.load(tenant.id));
    return { platformName: this.config.platformName, tenantName: this.config.platformName };
  }
}
