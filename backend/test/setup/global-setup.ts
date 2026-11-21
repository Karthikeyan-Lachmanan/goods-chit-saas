import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { TEST_APP_DB_URL, TEST_OWNER_DB_URL } from './env';

/** Wipes all data (not the schema) from the test database. */
async function wipe(): Promise<void> {
  const owner = new PrismaClient({ datasources: { db: { url: TEST_OWNER_DB_URL } } });
  try {
    const tables = await owner.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length) {
      await owner.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
    }
  } finally {
    await owner.$disconnect();
  }
}

/**
 * Wipes leftover data first (a new constraint must never fail on rows from an
 * earlier run), applies migrations, then wipes again.
 */
export default async function globalSetup(): Promise<void> {
  await wipe();
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: TEST_APP_DB_URL, MIGRATION_DATABASE_URL: TEST_OWNER_DB_URL },
  });
  await wipe();
}
