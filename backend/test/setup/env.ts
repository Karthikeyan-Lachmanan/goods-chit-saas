// Integration tests run against the dedicated goodschit_test database as the
// least-privilege runtime role, exactly like production.
export const TEST_APP_DB_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://chit_app:chit_app_dev_pw@localhost:5433/goodschit_test?schema=public';
export const TEST_OWNER_DB_URL =
  process.env.TEST_MIGRATION_DATABASE_URL ??
  'postgresql://chit_owner:chit_owner_dev_pw@localhost:5433/goodschit_test?schema=public';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_APP_DB_URL;
process.env.MIGRATION_DATABASE_URL = TEST_OWNER_DB_URL;
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789-0123456789';
process.env.PLATFORM_HOST = 'app.platform.test';
process.env.PLATFORM_ROOT_DOMAIN = 'platform.test';
process.env.TRUST_PROXY_HOPS = '0';
process.env.CORS_ORIGINS = '';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.OTP_HMAC_SECRET = 'test-otp-hmac-secret-0123456789-0123456789';
process.env.EMAIL_PROVIDER = 'memory';
process.env.EMAIL_DELIVERY = 'inline';
process.env.APP_BASE_URL = 'http://app.platform.test';
process.env.PLATFORM_NAME = 'GoodsChit';
// Cooldown is exercised explicitly in its own suite.
process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
