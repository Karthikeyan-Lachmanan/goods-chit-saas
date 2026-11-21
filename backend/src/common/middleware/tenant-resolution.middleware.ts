import { Inject, Injectable, NestMiddleware, NotFoundException } from '@nestjs/common';
import type { DomainType, TenantStatus } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../database/prisma.service';
import { isValidSlug, normalizeHostname } from '../utils/hostname';

export const CENTRAL_TENANT_HEADER = 'x-tenant-slug';

/**
 * Resolves the tenant of every request from the hostname (spec 3.3).
 *
 * - req.hostname honours X-Forwarded-Host only when TRUST_PROXY_HOPS > 0, i.e.
 *   only when the request came through our own reverse proxy.
 * - Tenant hosts (platform subdomain or custom domain) resolve only through an
 *   ACTIVE + VERIFIED tenant_domains row.
 * - On the central platform host a customer may pick a tenant by slug
 *   (central hosted portal, spec 3.1). The slug only *selects* a tenant;
 *   authenticated requests are still validated against the user's membership
 *   by AuthGuard, and tokens are bound to a single tenant.
 * - A client-supplied tenant id is never read.
 */
@Injectable()
export class TenantResolutionMiddleware implements NestMiddleware {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
      const host = normalizeHostname(req.hostname);
      req.hostKind = 'unknown';
      req.tenant = undefined;

      if (host && host === this.config.platformHost) {
        req.hostKind = 'platform';
        const rawSlug = req.header(CENTRAL_TENANT_HEADER);
        if (rawSlug !== undefined) {
          const slug = rawSlug.trim().toLowerCase();
          const t = isValidSlug(slug)
            ? await this.prisma.tenant.findUnique({
                where: { tenantSlug: slug },
                select: { id: true, tenantSlug: true, status: true },
              })
            : null;
          if (!t) throw new NotFoundException('Unknown tenant');
          req.tenant = { id: t.id, slug: t.tenantSlug, status: t.status, source: 'central-portal' };
        }
      } else if (host) {
        const rows = await this.prisma.$queryRaw<
          { tenant_id: string; tenant_slug: string; tenant_status: TenantStatus; domain_type: DomainType }[]
        >`SELECT tenant_id, tenant_slug, tenant_status, domain_type FROM resolve_tenant_by_host(${host})`;
        if (rows.length === 1) {
          req.hostKind = 'tenant';
          req.tenant = {
            id: rows[0].tenant_id,
            slug: rows[0].tenant_slug,
            status: rows[0].tenant_status,
            source: 'domain',
            domainType: rows[0].domain_type,
          };
        }
      }

      // req.path is relative to the middleware mount point; originalUrl holds the full path.
      if (req.hostKind === 'unknown' && !isHealthPath(req.originalUrl.split('?')[0]!)) {
        throw new NotFoundException('Unknown host');
      }
      next();
    } catch (err) {
      next(err);
    }
  }
}

function isHealthPath(path: string): boolean {
  return path === '/api/v1/health' || path === '/api/v1/health/';
}
