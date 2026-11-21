/**
 * Typed, validated configuration. The process refuses to start on invalid config
 * rather than running with insecure defaults.
 */
export type EmailProviderKind = 'outbox' | 'smtp' | 'memory';
export type EmailDeliveryMode = 'queue' | 'inline';

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  /** Interface to bind. Unset = all interfaces; 127.0.0.1 keeps the API private behind the web app's proxy. */
  listenHost?: string;
  databaseUrl: string;
  redisUrl: string;
  jwt: { accessSecret: string; accessTtlSeconds: number; issuer: string; audience: string };
  refreshTokenTtlDays: number;
  platformHost: string;
  platformRootDomain: string;
  platformName: string;
  /** Public base URL of the platform host (links in emails sent from the central portal). */
  appBaseUrl: string;
  trustProxyHops: number;
  corsOrigins: string[];
  email: {
    provider: EmailProviderKind;
    smtpUrl?: string;
    fromAddress: string;
    fromName: string;
    /** queue = BullMQ background delivery with retries; inline = send in-process (tests / no Redis). */
    delivery: EmailDeliveryMode;
    outboxDir: string;
  };
  otp: {
    hmacSecret: string;
    length: number;
    ttlSeconds: number;
    resendCooldownSeconds: number;
    maxAttempts: number;
    maxPerEmailPerHour: number;
    maxPerIpPerHour: number;
    maxPerTenantPerHour: number;
  };
  passwordResetTtlMinutes: number;
}

function required(env: NodeJS.ProcessEnv, key: string): string {
  const v = env[key];
  if (!v || v.trim() === '') throw new Error(`Missing required environment variable ${key}`);
  return v.trim();
}

function int(env: NodeJS.ProcessEnv, key: string, fallback: number, min = 0): number {
  const raw = env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) throw new Error(`${key} must be an integer >= ${min}`);
  return n;
}

function oneOf<T extends string>(env: NodeJS.ProcessEnv, key: string, allowed: readonly T[], fallback: T): T {
  const v = (env[key] ?? fallback).trim() as T;
  if (!allowed.includes(v)) throw new Error(`${key} must be one of ${allowed.join(', ')}`);
  return v;
}

function secret(env: NodeJS.ProcessEnv, key: string, nodeEnv: string): string {
  const v = required(env, key);
  if (v.length < 32) throw new Error(`${key} must be at least 32 characters`);
  if (nodeEnv === 'production' && v.startsWith('change-me')) throw new Error(`${key} must be changed in production`);
  return v;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV ?? 'development') as AppConfig['nodeEnv'];
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test or production');
  }

  const provider = oneOf(env, 'EMAIL_PROVIDER', ['outbox', 'smtp', 'memory'] as const, nodeEnv === 'test' ? 'memory' : 'outbox');
  if (nodeEnv === 'production' && provider !== 'smtp') {
    throw new Error('EMAIL_PROVIDER must be a real provider (smtp) in production');
  }
  if (provider === 'smtp') required(env, 'SMTP_URL');

  return {
    nodeEnv,
    port: int(env, 'PORT', 4000, 1),
    listenHost: env.LISTEN_HOST?.trim() || undefined,
    databaseUrl: required(env, 'DATABASE_URL'),
    redisUrl: env.REDIS_URL?.trim() || 'redis://localhost:6380',
    jwt: {
      accessSecret: secret(env, 'JWT_ACCESS_SECRET', nodeEnv),
      accessTtlSeconds: int(env, 'JWT_ACCESS_TTL_SECONDS', 900, 60),
      issuer: 'goodschit-api',
      audience: 'goodschit',
    },
    refreshTokenTtlDays: int(env, 'REFRESH_TOKEN_TTL_DAYS', 30, 1),
    platformHost: required(env, 'PLATFORM_HOST').toLowerCase(),
    platformRootDomain: required(env, 'PLATFORM_ROOT_DOMAIN').toLowerCase(),
    platformName: env.PLATFORM_NAME?.trim() || 'GoodsChit',
    appBaseUrl: (env.APP_BASE_URL?.trim() || 'http://app.localhost:3000').replace(/\/+$/, ''),
    trustProxyHops: int(env, 'TRUST_PROXY_HOPS', 0),
    corsOrigins: (env.CORS_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    email: {
      provider,
      smtpUrl: env.SMTP_URL?.trim() || undefined,
      fromAddress: env.EMAIL_FROM_ADDRESS?.trim() || 'no-reply@platform.local',
      fromName: env.EMAIL_FROM_NAME?.trim() || env.PLATFORM_NAME?.trim() || 'GoodsChit',
      delivery: oneOf(env, 'EMAIL_DELIVERY', ['queue', 'inline'] as const, nodeEnv === 'test' ? 'inline' : 'queue'),
      outboxDir: env.EMAIL_OUTBOX_DIR?.trim() || '.outbox',
    },
    otp: {
      hmacSecret: secret(env, 'OTP_HMAC_SECRET', nodeEnv),
      length: 6,
      ttlSeconds: int(env, 'OTP_TTL_SECONDS', 300, 30),
      resendCooldownSeconds: int(env, 'OTP_RESEND_COOLDOWN_SECONDS', 60, 0),
      maxAttempts: int(env, 'OTP_MAX_ATTEMPTS', 5, 1),
      maxPerEmailPerHour: int(env, 'OTP_MAX_PER_EMAIL_PER_HOUR', 5, 1),
      maxPerIpPerHour: int(env, 'OTP_MAX_PER_IP_PER_HOUR', 20, 1),
      maxPerTenantPerHour: int(env, 'OTP_MAX_PER_TENANT_PER_HOUR', 1000, 1),
    },
    passwordResetTtlMinutes: int(env, 'PASSWORD_RESET_TTL_MINUTES', 30, 5),
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
