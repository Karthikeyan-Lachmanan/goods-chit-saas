import { activeDict } from '@/i18n';
import { centralTenant } from '../tenant/host-context';

/**
 * API client.
 * - The access token lives in memory only (never localStorage), so XSS cannot
 *   lift a long-lived credential; the refresh token is an httpOnly cookie.
 * - Refresh is serialised across tabs with the Web Locks API (and deduplicated
 *   within a tab). The backend revokes the whole session family when a rotated
 *   refresh token is replayed, so two concurrent refreshes must never race.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Machine-readable reason, e.g. 'email_verification_required', 'otp_invalid'. */
    public readonly code?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

type Listener = (token: string | null) => void;

let accessToken: string | null = null;
const listeners = new Set<Listener>();

export const tokenStore = {
  get: () => accessToken,
  set(token: string | null) {
    accessToken = token;
    listeners.forEach((l) => l(token));
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

const BASE = '/api/v1';

function baseHeaders(): Headers {
  const h = new Headers({ Accept: 'application/json' });
  const slug = centralTenant.get();
  if (slug) h.set('X-Tenant-Slug', slug);
  return h;
}

async function parseError(res: Response): Promise<ApiError> {
  let message = res.statusText || 'Request failed';
  let code: string | undefined;
  let details: Record<string, unknown> | undefined;
  try {
    const body = await res.json();
    const m = body?.message;
    message = Array.isArray(m) ? m.join('. ') : (m ?? message);
    code = body?.code ?? body?.error;
    details = body?.details;
  } catch {
    /* non-JSON error */
  }
  // Generic throttler responses carry no reason code; domain-specific 429s keep their message.
  if (res.status === 429 && !details) message = 'Too many attempts. Please wait a moment and try again.';
  return new ApiError(res.status, message, code, details);
}

let inflightRefresh: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const headers = baseHeaders();
  headers.set('X-CSRF-Protection', '1');
  const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers, credentials: 'same-origin' });
  if (!res.ok) {
    tokenStore.set(null);
    return false;
  }
  const body = (await res.json()) as { accessToken: string };
  tokenStore.set(body.accessToken);
  return true;
}

/** Exchanges the refresh cookie for a new access token. Resolves false when there is no valid session. */
export function refreshSession(): Promise<boolean> {
  if (!inflightRefresh) {
    const run = () => doRefresh().catch(() => false);
    const locked =
      typeof navigator !== 'undefined' && 'locks' in navigator
        ? navigator.locks.request('gc-auth-refresh', run)
        : run();
    inflightRefresh = Promise.resolve(locked).finally(() => {
      inflightRefresh = null;
    });
  }
  return inflightRefresh;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Attach the bearer token and retry once after refreshing on 401. Default true. */
  auth?: boolean;
  headers?: Record<string, string>;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true } = opts;
  const qs = query
    ? '?' +
      new URLSearchParams(
        Object.entries(query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';

  const send = () => {
    const headers = baseHeaders();
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (auth && accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    for (const [k, v] of Object.entries(opts.headers ?? {})) headers.set(k, v);
    return fetch(`${BASE}${path}${qs === '?' ? '' : qs}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  };

  let res = await send();
  if (res.status === 401 && auth && (await refreshSession())) res = await send();
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** The viewer-language message for an error: known server codes are translated, others keep the server text. */
export function errorMessage(e: unknown): string {
  const c = activeDict().common;
  if (e instanceof ApiError) {
    if (e.code && c.errors[e.code]) return c.errors[e.code]!;
    if (e.status === 429) return c.errors.too_many_requests!;
    if (e.status === 0) return c.networkError;
    return e.message || c.somethingWrong;
  }
  if (e instanceof TypeError) return c.networkError; // fetch failed
  return e instanceof Error && e.message ? e.message : c.somethingWrong;
}
