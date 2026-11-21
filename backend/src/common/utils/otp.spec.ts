import { generateOtp, hashOtp, otpMatches } from './otp';

const SECRET = 'unit-test-secret-0123456789-0123456789';

describe('otp utils', () => {
  it('generates fixed-length numeric codes', () => {
    for (let i = 0; i < 200; i++) expect(generateOtp()).toMatch(/^\d{6}$/);
  });

  it('matches only the right code for the right challenge', () => {
    const h = hashOtp(SECRET, 'challenge-1', '012345');
    expect(otpMatches(SECRET, 'challenge-1', '012345', h)).toBe(true);
    expect(otpMatches(SECRET, 'challenge-1', '012346', h)).toBe(false);
    expect(otpMatches(SECRET, 'challenge-2', '012345', h)).toBe(false);
    expect(otpMatches('another-secret-0123456789-0123456789', 'challenge-1', '012345', h)).toBe(false);
  });

  it('never stores the plaintext', () => {
    expect(hashOtp(SECRET, 'c', '123456')).not.toContain('123456');
  });
});
