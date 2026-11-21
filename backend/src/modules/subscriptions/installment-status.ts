import { Prisma, type InstallmentStatus } from '@prisma/client';
import { addDays, fromDbDate, IsoDate } from '../../common/utils/dates';

export interface InstallmentLike {
  installmentNumber: number;
  dueDate: Date;
  amountDue: Prisma.Decimal;
  amountPaid: Prisma.Decimal;
  status: InstallmentStatus;
}

/**
 * Status as of `today`, derived from due date, grace period and paid amount
 * (spec 7.4). WAIVED is an explicit decision and is kept as stored.
 */
export function effectiveStatus(i: InstallmentLike, graceDays: number, today: IsoDate): InstallmentStatus {
  if (i.status === 'WAIVED') return 'WAIVED';
  if (i.amountPaid.gte(i.amountDue)) return 'PAID';
  const due = fromDbDate(i.dueDate);
  const overdue = today > addDays(due, graceDays);
  if (i.amountPaid.gt(0)) return overdue ? 'OVERDUE' : 'PARTIALLY_PAID';
  if (today < due) return 'UPCOMING';
  return overdue ? 'OVERDUE' : 'DUE';
}

export function presentInstallment(i: InstallmentLike & { id: string }, graceDays: number, today: IsoDate) {
  return {
    id: i.id,
    installmentNumber: i.installmentNumber,
    dueDate: fromDbDate(i.dueDate),
    amountDue: i.amountDue.toFixed(2),
    amountPaid: i.amountPaid.toFixed(2),
    balance: i.amountDue.minus(i.amountPaid).toFixed(2),
    status: effectiveStatus(i, graceDays, today),
  };
}

/** Totals and "what's next" for a subscription's installments. */
export function scheduleSummary(rows: InstallmentLike[], graceDays: number, today: IsoDate) {
  const D = Prisma.Decimal;
  let due = new D(0);
  let paid = new D(0);
  let overdueAmount = new D(0);
  let overdueCount = 0;
  let next: { installmentNumber: number; dueDate: IsoDate; amount: string } | null = null;
  for (const r of [...rows].sort((a, b) => a.installmentNumber - b.installmentNumber)) {
    due = due.plus(r.amountDue);
    paid = paid.plus(r.amountPaid);
    const s = effectiveStatus(r, graceDays, today);
    if (s === 'OVERDUE') {
      overdueCount += 1;
      overdueAmount = overdueAmount.plus(r.amountDue.minus(r.amountPaid));
    }
    if (!next && s !== 'PAID' && s !== 'WAIVED') {
      next = { installmentNumber: r.installmentNumber, dueDate: fromDbDate(r.dueDate), amount: r.amountDue.minus(r.amountPaid).toFixed(2) };
    }
  }
  return {
    totalDue: due.toFixed(2),
    totalPaid: paid.toFixed(2),
    outstanding: due.minus(paid).toFixed(2),
    overdueCount,
    overdueAmount: overdueAmount.toFixed(2),
    nextInstallment: next,
    installmentsPaid: rows.filter((r) => effectiveStatus(r, graceDays, today) === 'PAID').length,
    installmentCount: rows.length,
  };
}
