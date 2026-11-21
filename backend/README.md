# GoodsChit backend (NestJS modular monolith)

Phase 1 - platform foundation: tenants, domains, tenant resolution, PostgreSQL RLS,
composite tenant-aware foreign keys, authentication and RBAC.

## Run locally

```bash
docker compose up -d            # from repo root: Postgres :5433, Redis :6380
cd backend
cp .env.example .env
npm install
npm run db:migrate              # runs as chit_owner (MIGRATION_DATABASE_URL)
npm run db:seed                 # creates the super admin from SEED_SUPER_ADMIN_*
npm run start:dev               # http://localhost:4000/api/v1, Swagger at /api/docs
```

Tenant resolution uses the `Host` header. Locally, `app.localhost` is the platform
host and `<slug>.localhost` are tenant subdomains (most browsers resolve `*.localhost`
to 127.0.0.1; with curl pass `-H "Host: tenant-a.localhost"`).

## Tests

```bash
npm test                  # unit
npm run test:integration  # against goodschit_test as chit_app (migrates + wipes it first)
npm run test:all
```

## Tenant isolation model

| Layer | Mechanism |
|---|---|
| Request | `TenantResolutionMiddleware` resolves the tenant from the hostname via an ACTIVE + VERIFIED `tenant_domains` row (or a slug on the central portal). Client-supplied tenant ids are never read. |
| Auth | Access tokens are bound to one tenant (`tid`) and must match the resolved tenant; membership and permissions are re-read from the DB on every request; sessions are checked server-side. |
| Database | `PrismaService.withTenant()` sets `app.tenant_id` with `set_config(..., true)` (transaction-local, so no leakage across pooled connections). Every table with `tenant_id` has RLS enabled + forced. `chit_app` has no BYPASSRLS. |
| Integrity | `UNIQUE (tenant_id, id)` + composite `(tenant_id, fk)` foreign keys make cross-tenant references impossible even if RLS were bypassed. `tenant_id` is immutable (trigger). Audit tables are append-only for `chit_app`. |
| Super admin | No bypass. Cross-tenant reads go through narrow `SECURITY DEFINER` functions (`resolve_tenant_by_host`, `domain_is_taken`, `platform_tenant_usage`). Tenant provisioning writes under the new tenant's context. |

New tenant-owned tables must: include `tenant_id`, `@@unique([tenantId, id])`, use composite
relations to other tenant-owned tables, and be added to the RLS loop in a migration.
`test/database-isolation.int-spec.ts` fails if any `tenant_id` table lacks RLS.

## Customers & email (Phase 2)

- **Customer accounts are tenant-scoped**: the same email can register independently with
  different businesses. Customer tokens (`scope: customer`) are rejected by every staff and
  platform API, and vice versa.
- **Registration flow** is driven by two tenant settings:
  `requireEmailVerification` (default on) → `PENDING_VERIFICATION` until the OTP is entered;
  `requireCustomerApproval` → `PENDING_APPROVAL` until staff approve. Turning verification off
  never marks an email verified (`email_verified_at` stays NULL).
- **Email** goes through one central provider (`EMAIL_PROVIDER`):
  `outbox` (dev) writes every email to `backend/.outbox/` as `.html` + `.txt`, so you can read
  OTP codes and reset links locally; `smtp` sends via any SMTP relay (`SMTP_URL`).
  Delivery runs on a BullMQ queue in Redis (`EMAIL_DELIVERY=queue`) with retries; the job id
  is the challenge id, and jobs carrying codes are deleted on completion or final failure.
- **OTP policy**: 6 digits, 5 min expiry, 60 s resend cooldown, 5 attempts per code, new code
  invalidates old ones, limits per email / IP / tenant per hour. Codes are stored as
  HMAC-SHA256 (`OTP_HMAC_SECRET`), never in plaintext or logs.
- **Password reset** (`/auth/forgot-password`, `/auth/reset-password`) works for staff
  (`accountType: staff`) and customers (`accountType: customer`); links point back at the
  verified host the request came from.

## Deployment notes

- The `chit_app` role must exist before migrations run (`infra/postgres/init/01-roles.sql`).
- Set `TRUST_PROXY_HOPS` to the number of reverse proxies in front of the API; the proxy
  must overwrite `X-Forwarded-Host`/`X-Forwarded-For`.
- Custom domains: a tenant adds the domain, publishes the TXT record
  `_goodschit-verification.<domain>` with the token shown, calls verify, then enables it.
  Certificate provisioning is an ops step; record it with
  `PATCH /platform/tenants/:id/domains/:domainId/ssl`.
