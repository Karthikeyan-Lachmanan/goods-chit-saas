import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Single database entry point.
 *
 * - `withTenant` is the ONLY way to touch tenant-owned tables. It opens a
 *   transaction and sets `app.tenant_id` with set_config(..., is_local=true), so
 *   the setting is discarded at COMMIT/ROLLBACK and can never leak to the next
 *   user of a pooled connection. RLS policies compare every row against it.
 * - Platform tables (tenants, platform_users, auth_sessions, permissions...) can
 *   be used directly through this client.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async withTenant<T>(
    tenantId: string,
    fn: (tx: Tx) => Promise<T>,
    options?: { isolationLevel?: Prisma.TransactionIsolationLevel; timeoutMs?: number },
  ): Promise<T> {
    if (!UUID_RE.test(tenantId)) throw new Error('withTenant requires a tenant UUID');
    return this.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        return fn(tx);
      },
      { isolationLevel: options?.isolationLevel, timeout: options?.timeoutMs ?? 15000 },
    );
  }
}
