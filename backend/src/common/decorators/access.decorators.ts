import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { PermissionKey } from '../../modules/authorization/permissions.catalog';

export const ACCESS_KEY = 'access-policy';

/**
 * Every route has exactly one access policy. Routes without a decorator default
 * to 'tenant' (authenticated tenant staff member) - secure by default.
 */
export type AccessPolicy =
  /** No auth, works on any known host. */
  | { kind: 'public' }
  /** No auth, but requires a resolved ACTIVE tenant (public tenant APIs). */
  | { kind: 'tenant-public' }
  /** Authenticated staff member of the resolved tenant, holding all listed permissions. */
  | { kind: 'tenant'; permissions: PermissionKey[] }
  /** Super admin on the platform host. */
  | { kind: 'platform' }
  /** Customer of the resolved tenant. */
  | { kind: 'customer'; requireActive: boolean; requireVerifiedEmail: boolean }
  /** Any authenticated session (staff, platform or customer), e.g. /auth/me. */
  | { kind: 'authenticated' };

export const Public = () => SetMetadata(ACCESS_KEY, { kind: 'public' } satisfies AccessPolicy);
export const TenantPublic = () => SetMetadata(ACCESS_KEY, { kind: 'tenant-public' } satisfies AccessPolicy);
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(ACCESS_KEY, { kind: 'tenant', permissions } satisfies AccessPolicy);
export const TenantMember = () => SetMetadata(ACCESS_KEY, { kind: 'tenant', permissions: [] } satisfies AccessPolicy);
export const PlatformAdmin = () => SetMetadata(ACCESS_KEY, { kind: 'platform' } satisfies AccessPolicy);
export const Authenticated = () => SetMetadata(ACCESS_KEY, { kind: 'authenticated' } satisfies AccessPolicy);
/**
 * Customer portal routes. `requireActive`: only approved, active customers.
 * `requireVerifiedEmail`: when the tenant requires email verification, block
 * customers whose email is still unverified (e.g. registered while it was off).
 */
export const CustomerAccess = (opts: { requireActive?: boolean; requireVerifiedEmail?: boolean } = {}) =>
  SetMetadata(ACCESS_KEY, {
    kind: 'customer',
    requireActive: opts.requireActive ?? false,
    requireVerifiedEmail: opts.requireVerifiedEmail ?? false,
  } satisfies AccessPolicy);

export const CurrentAuth = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.auth;
});

export const CurrentTenant = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.tenant;
});

/** Requester metadata for audit records. */
export const ClientIp = createParamDecorator((_d: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.ip ?? null;
});
