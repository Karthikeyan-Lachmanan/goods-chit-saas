import type { Prisma } from '@prisma/client';

type Row = { id: string; installmentNumber: number; dueDate: Date; amountDue: Prisma.Decimal; amountPaid: Prisma.Decimal; status: string; payments: unknown[] };

const isOpen = (i: Row) => i.status !== 'WAIVED' && i.amountPaid.lt(i.amountDue);

/**
 * The unpaid EMIs that can be paid now, oldest first: consecutive from the first unpaid one.
 * Arrears, this month and any future month may be collected (paying ahead is allowed),
 * but always in order, so a later EMI with a pending payment ends the run.
 */
export function payableInstallments<T extends Row>(rows: T[]): T[] {
  const out: T[] = [];
  for (const i of rows) {
    if (!isOpen(i)) continue;
    if (i.payments.length) {
      if (out.length) break;
      continue;
    }
    out.push(i);
  }
  return out;
}
