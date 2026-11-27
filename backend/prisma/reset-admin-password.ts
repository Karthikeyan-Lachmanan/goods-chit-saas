/**
 * Resets a platform user's password. One-off admin recovery tool.
 * Usage (PowerShell):
 *   $env:DATABASE_URL = "<neon direct connection string>"
 *   $env:RESET_EMAIL = "you@example.com"
 *   $env:RESET_PASSWORD = "<a strong new password, min 10 chars>"
 *   npm run reset:admin
 *   Remove-Item Env:DATABASE_URL, Env:RESET_EMAIL, Env:RESET_PASSWORD
 */
import '../src/load-env';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

async function main() {
  const email = process.env.RESET_EMAIL?.trim().toLowerCase();
  const password = process.env.RESET_PASSWORD;
  if (!email || !password || password.length < 10) {
    throw new Error('Set RESET_EMAIL and RESET_PASSWORD (min 10 chars)');
  }
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.platformUser.findUnique({ where: { email } });
    if (!existing) {
      const all = await prisma.platformUser.findMany({ select: { email: true, platformRole: true } });
      throw new Error(`No platform user with email "${email}". Existing: ${JSON.stringify(all)}`);
    }
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
    await prisma.platformUser.update({ where: { email }, data: { passwordHash } });
    console.log(`Password reset for ${email} (role: ${existing.platformRole}).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
