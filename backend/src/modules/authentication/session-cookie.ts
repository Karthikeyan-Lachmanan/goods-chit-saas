import type { Request, Response } from 'express';
import type { AppConfig } from '../../config/configuration';
import type { IssuedTokens } from './token.service';

export const REFRESH_COOKIE = 'gc_rt';
export const CSRF_HEADER = 'x-csrf-protection';
const COOKIE_PATH = '/api/v1/auth';

/** Sets the httpOnly refresh cookie and returns the public part of a new session. */
export function writeSession(res: Response, config: AppConfig, issued: IssuedTokens) {
  res.cookie(REFRESH_COOKIE, issued.refreshToken, {
    httpOnly: true,
    secure: config.nodeEnv === 'production',
    sameSite: 'strict',
    path: COOKIE_PATH,
    expires: issued.refreshTokenExpiresAt,
  });
  res.setHeader('Cache-Control', 'no-store');
  return { accessToken: issued.accessToken, tokenType: 'Bearer' as const, expiresIn: issued.accessTokenExpiresIn };
}

export function clearSession(res: Response, config: AppConfig) {
  res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH, httpOnly: true, sameSite: 'strict', secure: config.nodeEnv === 'production' });
}

export function readRefreshCookie(req: Request): string | undefined {
  const v = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 && v.length < 200 ? v : undefined;
}
