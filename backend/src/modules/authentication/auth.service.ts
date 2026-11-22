import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { AuthContext, ResolvedTenant } from '../../common/types/request-context';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { MembershipService } from '../authorization/membership.service';
import { PasswordService } from './password.service';
import { logoUrl } from '../tenant-settings/tenant-logo.service';
import { hashRefreshToken, IssuedTokens, TokenService } from './token.service';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60_000;
const INVALID_CREDENTIALS = 'Invalid email or password';

export type AccountType = 'staff' | 'customer';

interface ClientInfo {
  ip?: string | null;
  userAgent?: string | null;
}

interface LockoutState {
  failedLoginCount: number;
  lockedUntil: Date | null;
}

function lockoutUpdate(state: LockoutState) {
  const failed = state.failedLoginCount + 1;
  const lock = failed >= MAX_FAILED_LOGINS;
  return { data: { failedLoginCount: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MS) : null }, locked: lock };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly memberships: MembershipService,
    private readonly audit: AuditService,
  ) {}

  login(email: string, password: string, accountType: AccountType, ctx: { tenant?: ResolvedTenant; hostKind?: string } & ClientInfo) {
    return accountType === 'customer' ? this.loginCustomer(email, password, ctx) : this.loginStaff(email, password, ctx);
  }

  /**
   * Staff / admin login.
   * - On a tenant host (or central portal with a tenant selected): requires an
   *   ACTIVE membership in that tenant; the session is bound to it.
   * - On the platform host with no tenant selected: super admins only.
   * Every failure returns the same generic message.
   */
  private async loginStaff(email: string, password: string, ctx: { tenant?: ResolvedTenant; hostKind?: string } & ClientInfo): Promise<IssuedTokens> {
    const user = await this.prisma.platformUser.findUnique({ where: { email: email.trim().toLowerCase() } });
    // Always run argon2 (dummy hash when the user does not exist) to avoid user enumeration by timing.
    const passwordOk = await this.passwords.verify(user?.passwordHash, password);
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (user.lockedUntil && user.lockedUntil > new Date()) throw new UnauthorizedException(INVALID_CREDENTIALS);
    if (!passwordOk) {
      const { data, locked } = lockoutUpdate(user);
      await this.prisma.platformUser.update({ where: { id: user.id }, data });
      if (locked) {
        await this.audit.platform({ actorId: user.id, action: 'auth.account_locked', entityType: 'platform_user', entityId: user.id, targetTenantId: ctx.tenant?.id, ipAddress: ctx.ip });
      }
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (user.status !== 'ACTIVE') throw new UnauthorizedException(INVALID_CREDENTIALS);

    let tokens: IssuedTokens;
    if (ctx.tenant) {
      if (ctx.tenant.status !== 'ACTIVE') throw new ForbiddenException('This business account is not active');
      if (!(await this.memberships.findActive(ctx.tenant.id, user.id))) throw new UnauthorizedException(INVALID_CREDENTIALS);
      tokens = await this.tokens.startSession({ subjectId: user.id, scope: 'tenant', tenantId: ctx.tenant.id, ...ctx });
    } else if (ctx.hostKind === 'platform' && user.platformRole === 'SUPER_ADMIN') {
      tokens = await this.tokens.startSession({ subjectId: user.id, scope: 'platform', ...ctx });
    } else {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await this.prisma.platformUser.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }
    await this.audit.platform({ actorId: user.id, action: 'auth.login', entityType: 'auth_session', entityId: tokens.sessionId, targetTenantId: ctx.tenant?.id, ipAddress: ctx.ip });
    return tokens;
  }

  /**
   * Customer login - always against the tenant resolved from the host. Account
   * state is only disclosed after a correct password, so it cannot be probed.
   */
  private async loginCustomer(email: string, password: string, ctx: { tenant?: ResolvedTenant } & ClientInfo): Promise<IssuedTokens> {
    const tenant = ctx.tenant;
    if (!tenant) {
      await this.passwords.verify(null, password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (tenant.status !== 'ACTIVE') throw new ForbiddenException('This business account is not active');
    const normalized = email.trim().toLowerCase();
    const customer = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.customer.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email: normalized } } }),
    );
    const passwordOk = await this.passwords.verify(customer?.passwordHash, password);
    if (!customer || !customer.passwordHash) throw new UnauthorizedException(INVALID_CREDENTIALS);
    if (customer.lockedUntil && customer.lockedUntil > new Date()) throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (!passwordOk) {
      const { data, locked } = lockoutUpdate(customer);
      await this.prisma.withTenant(tenant.id, async (tx) => {
        await tx.customer.update({ where: { id: customer.id }, data });
        if (locked) await this.audit.tenant(tx, tenant.id, { actorId: customer.id, action: 'auth.customer_locked', entityType: 'customer', entityId: customer.id, ipAddress: ctx.ip });
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    switch (customer.status) {
      case 'PENDING_VERIFICATION':
        throw new ForbiddenException({ message: 'Please verify your email address to finish registering.', code: 'email_verification_required' });
      case 'REJECTED':
        throw new ForbiddenException({ message: 'Your registration was not approved. Please contact the business.', code: 'registration_rejected' });
      case 'SUSPENDED':
        throw new ForbiddenException({ message: 'Your account is suspended. Please contact the business.', code: 'account_suspended' });
    }

    if (customer.failedLoginCount > 0 || customer.lockedUntil) {
      await this.prisma.withTenant(tenant.id, (tx) => tx.customer.update({ where: { id: customer.id }, data: { failedLoginCount: 0, lockedUntil: null } }));
    }
    return this.tokens.startSession({ subjectId: customer.id, scope: 'customer', tenantId: tenant.id, ...ctx });
  }

  /**
   * Refresh-token rotation with reuse detection. The presented token is revoked
   * atomically (conditional update) and a new token in the same family is issued.
   * Presenting an already-rotated token revokes the entire family.
   */
  async refresh(refreshToken: string, ctx: { tenant?: ResolvedTenant } & ClientInfo): Promise<IssuedTokens> {
    const session = await this.prisma.authSession.findUnique({
      where: { refreshTokenHash: hashRefreshToken(refreshToken) },
      include: { user: { select: { status: true, platformRole: true } } },
    });
    if (!session) throw new UnauthorizedException('Invalid refresh token');

    if (session.revokedAt) {
      if (session.revokedReason === 'rotated') {
        await this.prisma.authSession.updateMany({
          where: { familyId: session.familyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'reuse_detected' },
        });
        await this.audit.platform({
          actorId: session.userId ?? session.customerId, action: 'auth.refresh_token_reuse', entityType: 'auth_session',
          entityId: session.id, targetTenantId: session.boundTenantId, ipAddress: ctx.ip,
        });
      }
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (session.expiresAt <= new Date()) throw new UnauthorizedException('Invalid refresh token');

    // A session can only be refreshed on the tenant it is bound to.
    if ((ctx.tenant?.id ?? null) !== session.boundTenantId) throw new UnauthorizedException('Invalid refresh token');
    const scope = session.customerId ? 'customer' : session.boundTenantId ? 'tenant' : 'platform';
    const subjectId = (session.customerId ?? session.userId)!;

    if (scope === 'customer') {
      if (ctx.tenant!.status !== 'ACTIVE') throw new ForbiddenException('This business account is not active');
      const c = await this.prisma.withTenant(session.boundTenantId!, (tx) => tx.customer.findUnique({ where: { id: subjectId }, select: { status: true } }));
      if (!c || !['ACTIVE', 'PENDING_APPROVAL'].includes(c.status)) throw new UnauthorizedException('Invalid refresh token');
    } else {
      if (session.user?.status !== 'ACTIVE') throw new UnauthorizedException('Invalid refresh token');
      if (scope === 'tenant') {
        if (ctx.tenant!.status !== 'ACTIVE') throw new ForbiddenException('This business account is not active');
        if (!(await this.memberships.findActive(session.boundTenantId!, subjectId))) throw new UnauthorizedException('Invalid refresh token');
      } else if (session.user.platformRole !== 'SUPER_ADMIN') {
        throw new UnauthorizedException('Invalid refresh token');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'rotated' },
      });
      if (claimed.count !== 1) throw new UnauthorizedException('Invalid refresh token'); // concurrent refresh
      const issued = await this.tokens.issue({
        subjectId,
        scope,
        tenantId: session.boundTenantId ?? undefined,
        familyId: session.familyId,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        db: tx,
      });
      await tx.authSession.update({ where: { id: session.id }, data: { replacedById: issued.sessionId } });
      return issued;
    });
  }

  /** Revokes the session (idempotent). */
  async logout(refreshToken: string | undefined, accessSessionId?: string): Promise<void> {
    const now = new Date();
    if (refreshToken) {
      await this.prisma.authSession.updateMany({
        where: { refreshTokenHash: hashRefreshToken(refreshToken), revokedAt: null },
        data: { revokedAt: now, revokedReason: 'logout' },
      });
    }
    if (accessSessionId) {
      await this.prisma.authSession.updateMany({ where: { id: accessSessionId, revokedAt: null }, data: { revokedAt: now, revokedReason: 'logout' } });
    }
  }

  async me(auth: AuthContext) {
    if (auth.scope === 'customer') return this.customerMe(auth);
    const user = await this.prisma.platformUser.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { id: true, name: true, email: true, platformRole: true },
    });
    let tenant = null;
    let role = null;
    if (auth.tenantId) {
      const t = await this.prisma.tenant.findUnique({ where: { id: auth.tenantId }, select: { id: true, tenantName: true, tenantSlug: true } });
      const [r, logo] = await this.prisma.withTenant(auth.tenantId, (tx) =>
        Promise.all([
          tx.role.findUnique({ where: { id: auth.roleId }, select: { id: true, roleName: true } }),
          tx.tenantLogo.findUnique({ where: { tenantId: auth.tenantId! }, select: { updatedAt: true } }),
        ]),
      );
      role = r;
      tenant = t && { ...t, logoUrl: logoUrl(t.tenantSlug, logo?.updatedAt) };
    }
    return { user, scope: auth.scope, tenant, role, customer: null, permissions: [...auth.permissions].sort() };
  }

  private async customerMe(auth: AuthContext) {
    const tenantId = auth.tenantId!;
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, tenantName: true, tenantSlug: true } });
    return this.prisma.withTenant(tenantId, async (tx) => {
      const logo = await tx.tenantLogo.findUnique({ where: { tenantId }, select: { updatedAt: true } });
      const tenant = t && { ...t, logoUrl: logoUrl(t.tenantSlug, logo?.updatedAt) };
      const c = await tx.customer.findUniqueOrThrow({
        where: { id: auth.customerId! },
        select: { id: true, customerNumber: true, name: true, email: true, emailVerifiedAt: true, status: true },
      });
      const s = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { requireEmailVerification: true } });
      return {
        user: { id: c.id, name: c.name, email: c.email, platformRole: 'NONE' as const },
        scope: 'customer' as const,
        tenant,
        role: null,
        permissions: [],
        customer: {
          customerNumber: c.customerNumber,
          status: c.status,
          emailVerified: !!c.emailVerifiedAt,
          /** True when the tenant requires verification and this email is not yet verified. */
          emailVerificationRequired: (s?.requireEmailVerification ?? true) && !c.emailVerifiedAt,
        },
      };
    });
  }
}
