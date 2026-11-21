import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Tx } from '../../database/prisma.service';

/**
 * Mobile numbers identify customers: one customer per number per business,
 * compared on the last 10 digits ("+91 98765 43210" == "9876543210").
 * Enforced by the unique index customers_tenant_mobile_key; these helpers give
 * friendly errors before hitting it.
 */
export const mobileKey = (mobile: string) => mobile.replace(/\D/g, '').slice(-10);

export async function findCustomerByMobile(tx: Tx, mobile: string, exceptId?: string) {
  const key = mobileKey(mobile);
  if (!key) return null;
  const rows = exceptId
    ? await tx.$queryRaw<{ id: string; customer_number: string }[]>`SELECT id, customer_number FROM customers WHERE right(mobile_digits, 10) = ${key} AND id <> ${exceptId}::uuid LIMIT 1`
    : await tx.$queryRaw<{ id: string; customer_number: string }[]>`SELECT id, customer_number FROM customers WHERE right(mobile_digits, 10) = ${key} LIMIT 1`;
  return rows[0] ?? null;
}

/** For staff: names the existing customer. For customers: a plain message (never reveals whose number it is). */
export async function assertMobileFree(tx: Tx, mobile: string, opts: { exceptId?: string; forStaff?: boolean } = {}) {
  const hit = await findCustomerByMobile(tx, mobile, opts.exceptId);
  if (hit) {
    throw new ConflictException({
      message: opts.forStaff ? `Customer ${hit.customer_number} already uses this mobile number.` : 'This mobile number is already registered with us.',
      code: 'mobile_registered',
    });
  }
}

export function isMobileTaken(e: unknown) {
  return (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && JSON.stringify(e.meta ?? {}).includes('mobile'))
    || (e instanceof Error && e.message.includes('customers_tenant_mobile_key'));
}
