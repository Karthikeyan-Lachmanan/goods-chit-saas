import { payableInstallments } from '../payments/collect-window';
import { Injectable } from '@nestjs/common';
import { Prisma, type SubscriptionStatus } from '@prisma/client';
import { fromDbDate, IsoDate, toDbDate } from '../../common/utils/dates';
import { PrismaService, Tx } from '../../database/prisma.service';
import { CUSTOMER_SELECT } from '../customers/customers.service';
import { GoodsPlansService } from '../goods-plans/goods-plans.service';
import { scheduleSummary } from '../subscriptions/installment-status';
import { DELIVERABLE_STATUSES, OPEN_SUBSCRIPTION_STATUSES } from '../subscriptions/subscriptions.service';
import { ListMembersQuery, MemberView, MembersPeriodQuery } from './dto/members.dto';

const D = Prisma.Decimal;

/** A completed (or closed-early) plan whose goods have not been handed over yet. */
const TO_DELIVER: Prisma.SubscriptionWhereInput = { status: { in: DELIVERABLE_STATUSES }, deliveredAt: null };
const isToDeliver = (s: { status: SubscriptionStatus; deliveredAt: Date | null }) => DELIVERABLE_STATUSES.includes(s.status) && !s.deliveredAt;

/**
 * The period a staff member is looking at:
 * - 'current': the plan each customer is in now (pending, active, suspended, defaulted),
 *   or a completed one whose goods are still to be delivered;
 * - a year: plans that end (mature) in that year, i.e. that year's season, any status;
 * - 'all': every plan.
 */
type Period = 'current' | 'all' | number;

function parsePeriod(p?: string): Period {
  if (!p || p === 'current') return 'current';
  if (p === 'all') return 'all';
  const y = Number(p);
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : 'current';
}

function periodWhere(period: Period): Prisma.SubscriptionWhereInput {
  if (period === 'current') return { OR: [{ status: { in: OPEN_SUBSCRIPTION_STATUSES } }, TO_DELIVER] };
  if (period === 'all') return {};
  return { maturityDate: { gte: toDbDate(`${period}-01-01`), lte: toDbDate(`${period}-12-31`) } };
}

const graceOf = (snapshot: Prisma.JsonValue | undefined) => Number((snapshot as { config?: { gracePeriodDays?: number } } | null)?.config?.gracePeriodDays ?? 0);

const SUB_INCLUDE = {
  plan: { select: { id: true, planName: true } },
  planVersion: { select: { versionNumber: true } },
  terms: { select: { agreedTotalValue: true, termsSnapshot: true } },
  installments: { orderBy: { installmentNumber: 'asc' }, include: { payments: { where: { status: { in: ['PENDING_VERIFICATION', 'VERIFIED'] } }, select: { status: true } } } },
} satisfies Prisma.SubscriptionInclude;
type SubRow = Prisma.SubscriptionGetPayload<{ include: typeof SUB_INCLUDE }>;

/**
 * Customers together with their plan for a period: the single "Customers" view
 * staff work from (approvals, progress, what is due, payments to verify).
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: GoodsPlansService,
  ) {}

  list(tenantId: string, q: ListMembersQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const period = parsePeriod(q.period);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const where = this.customerWhere(period, q, today);
      const [total, customers] = await Promise.all([
        tx.customer.count({ where }),
        tx.customer.findMany({ where, select: CUSTOMER_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      ]);
      const ids = customers.map((c) => c.id);
      const [subs, counts] = ids.length
        ? await Promise.all([
            tx.subscription.findMany({
              where: { customerId: { in: ids }, ...periodWhere(period), ...(q.planId ? { planId: q.planId } : {}) },
              include: SUB_INCLUDE,
              orderBy: { createdAt: 'desc' },
            }),
            tx.subscription.groupBy({ by: ['customerId'], where: { customerId: { in: ids } }, _count: { _all: true } }),
          ])
        : [[], []];
      return {
        today,
        period: String(period),
        page,
        pageSize,
        total,
        items: customers.map((c) => {
          const mine = subs.filter((s) => s.customerId === c.id);
          // One plan per row: the open one first (the one awaiting delivery on that tab), else the most recent in the period.
          const sub = (q.view === 'DELIVER' ? mine.find(isToDeliver) : undefined)
            ?? mine.find((s) => OPEN_SUBSCRIPTION_STATUSES.includes(s.status)) ?? mine.find(isToDeliver) ?? mine[0] ?? null;
          return {
            ...c,
            planCount: counts.find((x) => x.customerId === c.id)?._count._all ?? 0,
            plan: sub ? presentPlan(sub, today) : null,
          };
        }),
      };
    });
  }

  /** Counts for the period + the years that have plans (for the year filter). */
  stats(tenantId: string, q: MembersPeriodQuery) {
    const period = parsePeriod(q.period);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const monthStart = `${today.slice(0, 7)}-01`;
      const count = (view: MemberView) => tx.customer.count({ where: this.customerWhere(period, { view }, today) });
      const [members, pending, verify, due, deliver, noPlan, suspended, all, collected, toVerify, settings, years] = await Promise.all([
        count('MEMBERS'), count('PENDING'), count('VERIFY'), count('DUE'), count('DELIVER'), count('NO_PLAN'), count('SUSPENDED'), count('ALL'),
        tx.payment.aggregate({ where: { status: 'VERIFIED', paidOn: { gte: toDbDate(monthStart) } }, _sum: { amount: true }, _count: { _all: true } }),
        tx.payment.aggregate({ where: { status: 'PENDING_VERIFICATION' }, _sum: { amount: true }, _count: { _all: true } }),
        tx.tenantSettings.findUnique({ where: { tenantId }, select: { requirePaymentVerification: true } }),
        this.planYears(tx),
      ]);
      return {
        today,
        period: String(period),
        counts: { MEMBERS: members, PENDING: pending, VERIFY: verify, DUE: due, DELIVER: deliver, NO_PLAN: noPlan, SUSPENDED: suspended, ALL: all },
        collectedThisMonth: { amount: (collected._sum.amount ?? new D(0)).toFixed(2), count: collected._count._all },
        pendingVerification: { amount: (toVerify._sum.amount ?? new D(0)).toFixed(2), count: toVerify._count._all },
        requiresVerification: !!settings?.requirePaymentVerification,
        years,
      };
    });
  }

  private async planYears(tx: Tx) {
    const rows = await tx.$queryRaw<{ y: number }[]>`SELECT DISTINCT EXTRACT(YEAR FROM maturity_date)::int AS y FROM subscriptions ORDER BY y DESC`;
    return rows.map((r) => r.y);
  }

  private customerWhere(period: Period, q: { view?: MemberView; search?: string; planId?: string }, today: IsoDate): Prisma.CustomerWhereInput {
    const inPeriod: Prisma.SubscriptionWhereInput = { ...periodWhere(period), ...(q.planId ? { planId: q.planId } : {}) };
    const s = q.search?.trim();
    const digits = s?.replace(/\D/g, '') ?? '';
    const search: Prisma.CustomerWhereInput = s
      ? {
          OR: [
            { name: { contains: s, mode: 'insensitive' } },
            { email: { contains: s.toLowerCase() } },
            { customerNumber: { contains: s.toUpperCase() } },
            { mobileNumber: { contains: s } },
            ...(digits.length >= 4 ? [{ mobileDigits: { contains: digits.slice(-10) } }] : []),
            { subscriptions: { some: { subscriptionNumber: { contains: s.toUpperCase() } } } },
          ],
        }
      : {};
    // Suspended customers only show on their own tab; rejected ones only under "All".
    const notBlocked: Prisma.CustomerWhereInput = { status: { notIn: ['SUSPENDED', 'REJECTED'] } };
    const views: Record<MemberView, Prisma.CustomerWhereInput> = {
      MEMBERS: { status: 'ACTIVE', subscriptions: { some: inPeriod } },
      PENDING: {
        ...notBlocked,
        OR: [
          { status: 'PENDING_APPROVAL' },
          { subscriptions: { some: { ...inPeriod, status: 'PENDING_APPROVAL' } } },
        ],
      },
      VERIFY: { ...notBlocked, subscriptions: { some: { ...inPeriod, payments: { some: { status: 'PENDING_VERIFICATION' } } } } },
      // An EMI that has fallen due and is not paid (payments cover a whole EMI, so unpaid = nothing paid).
      DUE: {
        ...notBlocked,
        subscriptions: {
          some: {
            ...inPeriod,
            status: { in: ['ACTIVE', 'DEFAULTED'] as SubscriptionStatus[] },
            installments: { some: { dueDate: { lte: toDbDate(today) }, amountPaid: 0, status: { not: 'WAIVED' }, payments: { none: { status: { in: ['PENDING_VERIFICATION', 'VERIFIED'] } } } } },
          },
        },
      },
      DELIVER: { ...notBlocked, subscriptions: { some: { AND: [inPeriod, TO_DELIVER] } } },
      NO_PLAN: { ...notBlocked, subscriptions: { none: inPeriod } },
      SUSPENDED: { status: 'SUSPENDED' },
      ALL: { status: { not: 'SUSPENDED' } },
    };
    return { AND: [views[q.view ?? 'MEMBERS'], search] };
  }
}

function presentPlan(s: SubRow, today: IsoDate) {
  const grace = graceOf(s.terms?.termsSnapshot);
  const snapshot = (s.terms?.termsSnapshot ?? {}) as { maturityValue?: string | null };
  const payable = payableInstallments(s.installments);
  const next = payable[0];
  return {
    subscriptionId: s.id,
    subscriptionNumber: s.subscriptionNumber,
    status: s.status,
    source: s.source,
    planId: s.plan.id,
    planName: s.plan.planName,
    versionNumber: s.planVersion.versionNumber,
    applicationDate: fromDbDate(s.applicationDate),
    startDate: fromDbDate(s.startDate),
    maturityDate: fromDbDate(s.maturityDate),
    completionDate: s.completionDate ? fromDbDate(s.completionDate) : null,
    deliveredAt: s.deliveredAt,
    agreedTotalValue: s.terms?.agreedTotalValue.toFixed(2) ?? null,
    maturityValue: snapshot.maturityValue ?? null,
    summary: scheduleSummary(s.installments, grace, today),
    pendingPayments: s.installments.reduce((n, i) => n + i.payments.filter((p) => p.status === 'PENDING_VERIFICATION').length, 0),
    /** EMIs that can be collected now (due by the end of next month, in order). */
    payableCount: (['ACTIVE', 'DEFAULTED'] as SubscriptionStatus[]).includes(s.status) ? payable.length : 0,
    next: next && (['ACTIVE', 'DEFAULTED'] as SubscriptionStatus[]).includes(s.status)
      ? { installmentId: next.id, installmentNumber: next.installmentNumber, dueDate: fromDbDate(next.dueDate), amount: next.amountDue.minus(next.amountPaid).toFixed(2) }
      : null,
  };
}
