/**
 * Creates (or promotes) the initial Super Admin. Idempotent.
 * Permissions are synced by the application on startup, not here.
 * Usage: npm run db:seed  (reads SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD)
 */
import '../src/load-env';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

async function main() {
  const email = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  if (!email || !password || password.length < 10) {
    throw new Error('Set SEED_SUPER_ADMIN_EMAIL and SEED_SUPER_ADMIN_PASSWORD (min 10 chars)');
  }
  const prisma = new PrismaClient();
  try {
    const existing = await prisma.platformUser.findUnique({ where: { email } });
    if (existing) {
      await prisma.platformUser.update({ where: { email }, data: { platformRole: 'SUPER_ADMIN' } });
      console.log(`Super admin ensured: ${email} (existing account, password unchanged)`);
    } else {
      const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
      await prisma.platformUser.create({ data: { name: 'Platform Admin', email, passwordHash, platformRole: 'SUPER_ADMIN' } });
      console.log(`Super admin created: ${email}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
