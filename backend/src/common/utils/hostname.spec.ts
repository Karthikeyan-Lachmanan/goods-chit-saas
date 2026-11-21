import { isValidSlug, isWithinDomain, normalizeHostname } from './hostname';

describe('normalizeHostname', () => {
  it.each([
    ['Chit.Business-A.com', 'chit.business-a.com'],
    ['tenant-a.yourplatform.com:443', 'tenant-a.yourplatform.com'],
    ['example.com.', 'example.com'],
    ['localhost:4000', 'localhost'],
    ['  app.localhost ', 'app.localhost'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeHostname(input)).toBe(expected);
  });

  it.each(['', '127.0.0.1', '[::1]', '-bad.com', 'bad-.com', 'a..b', 'intranet', 'evil.com/x', 'a_b.com'])(
    'rejects %p',
    (input) => {
      expect(normalizeHostname(input)).toBeNull();
    },
  );
});

describe('isValidSlug', () => {
  it('accepts normal slugs', () => {
    expect(isValidSlug('tenant-a')).toBe(true);
    expect(isValidSlug('abc123')).toBe(true);
  });
  it('rejects reserved, too short and malformed slugs', () => {
    for (const s of ['app', 'api', 'a', '-x1', 'x1-', 'Tenant', 'a.b']) expect(isValidSlug(s)).toBe(false);
  });
});

describe('isWithinDomain', () => {
  it('matches the domain and its subdomains only', () => {
    expect(isWithinDomain('a.platform.com', 'platform.com')).toBe(true);
    expect(isWithinDomain('platform.com', 'platform.com')).toBe(true);
    expect(isWithinDomain('evilplatform.com', 'platform.com')).toBe(false);
  });
});
