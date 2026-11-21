import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** Uniformly random numeric code from the CSPRNG (leading zeros preserved). */
export function generateOtp(length = 6): string {
  return randomInt(0, 10 ** length).toString().padStart(length, '0');
}

/**
 * HMAC-SHA256 keyed with a server secret and bound to the challenge id. A plain
 * hash of a 6-digit code is trivially brute-forced offline; an HMAC with a secret
 * that never touches the database is not.
 */
export function hashOtp(secret: string, challengeId: string, otp: string): string {
  return createHmac('sha256', secret).update(`${challengeId}:${otp}`, 'utf8').digest('hex');
}

export function otpMatches(secret: string, challengeId: string, otp: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashOtp(secret, challengeId, otp), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
