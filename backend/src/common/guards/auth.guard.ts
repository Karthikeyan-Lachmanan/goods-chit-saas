import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../../database/prisma.service';
import { MembershipService } from '../../modules/authorization/membership.service';
import { AccessTokenPayload, TokenService } from '../../modules/authentication/token.service';
import { ACCESS_KEY, AccessPolicy } from '../decorators/access.decorators';
import type { AuthContext } from '../types/request-context';

const DEFAULT_POLICY: AccessPolicy = { kind: 'tenant', permissions: [] };
const SCOPES = new Set(['tenant', 'platform', 'customer']);

/**
 * Global guard. Enforces the route's AccessPolicy:
 *  - authenticates the bearer token and its server-side session (so logout and
 *    revocation take effect immediately),
 *  - binds tenant and customer tokens to the tenant resolved from the hostname,
 *  - keeps the three audiences apart: customer tokens never reach staff or
 *    platform routes and vice versa,
 *  - re-validates staff membership/permissions and customer status from the
 *    database on every request,
 *  - checks required permissions.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    private readonly memberships: MembershipService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy =
      this.reflector.getAllAndOverride<AccessPolicy>(ACCESS_KEY, [context.getHandler(), context.getClass()]) ??
      DEFAULT_POLICY;
    const req = context.switchToHttp().getRequest<Request>();

    if (policy.kind === 'public') return true;
    if (policy.kind === 'tenant-public') {
      this.assertActiveTenant(req);
      return true;
    }

    const payload = this.authenticate(req);
    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sid },
      select: {
        userId: true,
        customerId: true,
        boundTenantId: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: { status: true, platformRole: true } },
      },
    });
    const subjectId = payload.scope === 'customer' ? session?.customerId : session?.userId;
    if (
      !session ||
      subjectId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      (session.boundTenantId ?? undefined) !== payload.tid ||
      (payload.scope !== 'customer' && session.user?.status !== 'ACTIVE')
    ) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    if (payload.scope === 'platform') return this.platform(req, policy, payload, session.user?.platformRole === 'SUPER_ADMIN');
    if (payload.scope === 'customer') return this.customer(req, policy, payload);
    return this.staff(req, policy, payload, session.user?.platformRole === 'SUPER_ADMIN');
  }

  private platform(req: Request, policy: AccessPolicy, payload: AccessTokenPayload, isSuperAdmin: boolean): boolean {
    if (policy.kind !== 'platform' && policy.kind !== 'authenticated') {
      throw new ForbiddenException('Platform session cannot access tenant resources');
    }
    if (req.hostKind !== 'platform' || !isSuperAdmin) throw new ForbiddenException();
    req.auth = { userId: payload.sub, sessionId: payload.sid, scope: 'platform', permissions: new Set(), isSuperAdmin };
    return true;
  }

  private async staff(req: Request, policy: AccessPolicy, payload: AccessTokenPayload, isSuperAdmin: boolean): Promise<boolean> {
    if (policy.kind === 'platform') throw new ForbiddenException('Platform administrator access required');
    if (policy.kind === 'customer') throw new ForbiddenException('This area is for customers');
    const tenant = this.assertTenantBinding(req, payload);
    const membership = await this.memberships.findActive(tenant.id, payload.sub);
    if (!membership) throw new ForbiddenException('No active membership in this tenant');

    req.auth = {
      userId: payload.sub,
      sessionId: payload.sid,
      scope: 'tenant',
      tenantId: tenant.id,
      membershipId: membership.membershipId,
      roleId: membership.roleId,
      permissions: membership.permissions,
      isSuperAdmin,
    };
    if (policy.kind === 'tenant') {
      const missing = policy.permissions.filter((p) => !membership.permissions.has(p));
      if (missing.length > 0) throw new ForbiddenException(`Missing permission: ${missing.join(', ')}`);
    }
    return true;
  }

  private async customer(req: Request, policy: AccessPolicy, payload: AccessTokenPayload): Promise<boolean> {
    if (policy.kind !== 'customer' && policy.kind !== 'authenticated') {
      throw new ForbiddenException('Staff access required');
    }
    const tenant = this.assertTenantBinding(req, payload);
    const state = await this.prisma.withTenant(tenant.id, async (tx) => {
      const c = await tx.customer.findUnique({ where: { id: payload.sub }, select: { status: true, emailVerifiedAt: true } });
      const s = await tx.tenantSettings.findUnique({ where: { tenantId: tenant.id }, select: { requireEmailVerification: true } });
      return c && { ...c, requireEmailVerification: s?.requireEmailVerification ?? true };
    });
    if (!state || state.status === 'SUSPENDED' || state.status === 'REJECTED' || state.status === 'PENDING_VERIFICATION') {
      throw new UnauthorizedException('Session is no longer valid');
    }
    if (policy.kind === 'customer') {
      if (policy.requireActive && state.status !== 'ACTIVE') {
        throw new ForbiddenException({ message: 'Your account is awaiting approval', code: 'customer_not_active' });
      }
      if (policy.requireVerifiedEmail && state.requireEmailVerification && !state.emailVerifiedAt) {
        throw new ForbiddenException({ message: 'Please verify your email address to continue', code: 'email_not_verified' });
      }
    }
    req.auth = {
      userId: '',
      customerId: payload.sub,
      sessionId: payload.sid,
      scope: 'customer',
      tenantId: tenant.id,
      permissions: new Set(),
      isSuperAdmin: false,
    } satisfies AuthContext;
    return true;
  }

  private authenticate(req: Request): AccessTokenPayload {
    const header = req.header('authorization');
    const match = header?.match(/^Bearer ([A-Za-z0-9\-_.]+)$/);
    if (!match) throw new UnauthorizedException('Missing bearer token');
    try {
      const payload = this.tokens.verifyAccessToken(match[1]);
      if (!payload.sub || !payload.sid || !SCOPES.has(payload.scope)) throw new Error('malformed');
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  /** Tenant/customer tokens are only valid on the tenant they were issued for. */
  private assertTenantBinding(req: Request, payload: AccessTokenPayload) {
    const tenant = this.assertActiveTenant(req);
    if (!payload.tid || payload.tid !== tenant.id) throw new UnauthorizedException('Token is not valid for this tenant');
    return tenant;
  }

  private assertActiveTenant(req: Request) {
    if (!req.tenant) throw new NotFoundException('No tenant for this host');
    if (req.tenant.status !== 'ACTIVE') throw new ForbiddenException('This business account is not active');
    return req.tenant;
  }
}
