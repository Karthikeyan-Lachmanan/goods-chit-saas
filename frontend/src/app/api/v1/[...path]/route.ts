import type { NextRequest } from 'next/server';

/**
 * Same-origin proxy: browser -> Next.js -> NestJS API.
 *
 * The backend resolves the tenant from the hostname, so we forward the
 * browser-facing Host as X-Forwarded-Host (the backend trusts it only when
 * TRUST_PROXY_HOPS > 0, i.e. when it sits behind this proxy / Nginx).
 * Keeping the API same-origin means the refresh cookie stays first-party and
 * no CORS configuration is needed for tenant custom domains.
 * In production Nginx can route /api directly to the backend instead.
 */
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:4000';

const FORWARD_REQUEST_HEADERS = ['content-type', 'authorization', 'cookie', 'x-csrf-protection', 'x-tenant-slug', 'user-agent', 'accept'];
const FORWARD_RESPONSE_HEADERS = ['content-type', 'cache-control', 'content-disposition', 'retry-after', 'x-content-type-options', 'content-security-policy'];

async function proxy(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  const target = new URL(`/api/v1/${path.map(encodeURIComponent).join('/')}`, BACKEND_URL);
  target.search = req.nextUrl.search;

  const headers = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const v = req.headers.get(name);
    if (v) headers.set(name, v);
  }
  headers.set('x-forwarded-host', req.headers.get('host') ?? '');
  headers.set('x-forwarded-proto', req.nextUrl.protocol.replace(':', ''));
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? req.headers.get('x-real-ip');
  if (clientIp) headers.set('x-forwarded-for', clientIp);

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body: hasBody ? await req.arrayBuffer() : undefined,
      redirect: 'manual',
      cache: 'no-store',
    });
  } catch {
    return Response.json({ statusCode: 502, error: 'bad_gateway', message: 'The service is temporarily unavailable' }, { status: 502 });
  }

  const out = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const v = upstream.headers.get(name);
    if (v) out.set(name, v);
  }
  for (const c of upstream.headers.getSetCookie()) out.append('set-cookie', c);

  return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: out });
}

export const GET = proxy;
export const POST = proxy;
export const PATCH = proxy;
export const PUT = proxy;
export const DELETE = proxy;
export const dynamic = 'force-dynamic';
