import type { Tx } from '../../database/prisma.service';

/**
 * Next value of a per-tenant counter, atomically (row lock via upsert). Must run
 * inside the tenant transaction. Used for human-readable numbers such as
 * CUS-000001; later phases reuse it for subscriptions, payments and receipts.
 */
export async function nextTenantNumber(tx: Tx, tenantId: string, sequence: string, prefix: string, width = 6): Promise<string> {
  const [row] = await tx.$queryRaw<{ value: bigint }[]>`
    INSERT INTO tenant_sequences (tenant_id, sequence_name, next_value)
    VALUES (${tenantId}::uuid, ${sequence}, 2)
    ON CONFLICT (tenant_id, sequence_name) DO UPDATE SET next_value = tenant_sequences.next_value + 1
    RETURNING next_value - 1 AS value`;
  return `${prefix}-${row!.value.toString().padStart(width, '0')}`;
}
