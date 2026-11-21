# GoodsChit web app (Next.js + Ant Design)

Platform admin (`/admin`), tenant console (`/console`) and public pages, with a dark
glass design system built on antd 6, framer-motion and an animated CSS aurora.

## Run locally

```bash
# backend running on :4000 (see ../backend/README.md) with TRUST_PROXY_HOPS=1
cd frontend
cp .env.example .env.local
npm install
npm run dev            # http://app.localhost:3000
```

- Platform admin / central portal: `http://app.localhost:3000`
- Tenant workspace: `http://<slug>.localhost:3000` (Chromium-based browsers and Firefox resolve `*.localhost` to 127.0.0.1)
- Plain `http://localhost:3000` redirects to the platform host (`src/middleware.ts`). Any other
  hostname is treated as a business domain and shows "Workspace not available" if no active
  business owns it.

If port 3000 is taken, use `npx next dev -p 3100`. The host-based tenant resolution
works on any port.

## How it talks to the API

`src/app/api/v1/[...path]/route.ts` proxies `/api/v1/*` to `BACKEND_URL` and forwards
the browser's host as `X-Forwarded-Host`, so the backend resolves the tenant from the
real hostname and the refresh cookie stays first-party. In production, Nginx can route
`/api` straight to the backend instead. Either way, the backend must not be reachable
except through that proxy, because it trusts the forwarded headers.

- The access token is kept in memory only. The refresh token is an httpOnly cookie.
- Token refresh is serialised across tabs with the Web Locks API. The backend revokes a
  whole session family if a rotated refresh token is replayed, so refreshes must never race.
- Route guards and permission-aware navigation are UX only. The backend authorises every call.

## Structure

```
src/app/(platform)/admin/…      super admin: overview, businesses, business detail
src/app/(tenant-admin)/console/… tenant: overview, staff, roles, domains, settings
src/app/login, src/app/page.tsx host-aware sign-in and landing
src/components/…                glass design system (GlassCard, StatCard, StatusPill, AppShell…)
src/features/…                  React Query hooks per domain
src/services/…                  API client, auth provider, host context
src/theme/theme.ts              antd theme tokens (tenant brand colour re-themes at runtime)
```
