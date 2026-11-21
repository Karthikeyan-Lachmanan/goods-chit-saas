const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
/** 3-63 chars, lower-case alphanumerics and inner hyphens (a valid DNS label). */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** Slugs that may never be used as a tenant subdomain. */
export const RESERVED_SLUGS = new Set([
  'app', 'api', 'www', 'admin', 'platform', 'mail', 'smtp', 'static', 'assets', 'cdn',
  'status', 'support', 'help', 'docs', 'auth', 'login', 'register', 'billing', 'dashboard',
]);

/**
 * Normalises a hostname: trims, lower-cases, removes a port and a trailing dot.
 * Returns null for anything that is not a syntactically valid DNS hostname
 * (IP literals and single-label hosts other than "localhost" are rejected).
 */
export function normalizeHostname(input: string | undefined | null): string | null {
  if (!input) return null;
  let h = input.trim().toLowerCase();
  if (h.startsWith('[')) return null; // IPv6 literal
  const colon = h.indexOf(':');
  if (colon !== -1) h = h.slice(0, colon);
  if (h.endsWith('.')) h = h.slice(0, -1);
  if (h.length === 0 || h.length > 253) return null;
  const labels = h.split('.');
  if (!labels.every((l) => LABEL_RE.test(l))) return null;
  if (labels.length === 1 && h !== 'localhost') return null;
  if (/^\d+$/.test(labels[labels.length - 1])) return null; // IPv4 / numeric TLD
  return h;
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug);
}

export function platformSubdomain(slug: string, rootDomain: string): string {
  return `${slug}.${rootDomain}`;
}

/** True if `host` equals `root` or is any subdomain of it. */
export function isWithinDomain(host: string, root: string): boolean {
  return host === root || host.endsWith(`.${root}`);
}

/** DNS TXT record name a tenant must publish to prove ownership of a custom domain. */
export function verificationRecordName(domain: string): string {
  return `_goodschit-verification.${domain}`;
}
