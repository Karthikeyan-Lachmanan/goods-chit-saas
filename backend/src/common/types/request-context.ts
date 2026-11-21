import type { DomainType, TenantStatus } from '@prisma/client';

/** How the tenant of the current request was determined. */
export type TenantResolutionSource = 'domain' | 'central-portal';

export interface ResolvedTenant {
  id: string;
  slug: string;
  status: TenantStatus;
  source: TenantResolutionSource;
  /** Set when resolved from a domain. */
  domainType?: DomainType;
}

/**
 * tenant   = staff member of a tenant
 * platform = super admin on the platform host
 * customer = tenant customer (customer portal)
 */
export type AuthScope = 'tenant' | 'platform' | 'customer';

export interface AuthContext {
  /** Staff / super admin id (platform_users). Unset for customers. */
  userId: string;
  sessionId: string;
  scope: AuthScope;
  /** Set for scope=tenant and scope=customer. */
  tenantId?: string;
  membershipId?: string;
  roleId?: string;
  /** Set for scope=customer. */
  customerId?: string;
  permissions: ReadonlySet<string>;
  isSuperAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Host classification set by TenantResolutionMiddleware. */
      hostKind?: 'platform' | 'tenant' | 'unknown';
      /** Tenant resolved server-side from the verified hostname. Never from a client-supplied id. */
      tenant?: ResolvedTenant;
      auth?: AuthContext;
    }
  }
}
