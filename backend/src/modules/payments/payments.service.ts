import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PaymentStatus } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { fromDbDate, IsoDate, isIsoDate, toDbDate } from '../../common/utils/dates';
import { nextTenantNumber } from '../../common/utils/sequences';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { GoodsPlansService } from '../goods-plans/goods-plans.service';
import { payableInstallments } from './collect-window';
import { CollectableQuery, ListPaymentsQuery, RecordPaymentDto } from './dto/payment.dto';

/** Payments are accepted on running plans only. */
const PAYABLE = ['ACTIVE', 'DEFAULTED'] as const;
/** A payment that still counts (or may count) for its installment. */
const LIVE: PaymentStatus[] = ['PENDING_VERIFICATION', 'VERIFIED'];

const D = Prisma.Decimal;
const money = (d: Prisma.Decimal) => d.toFixed(2);

function liveViolation(e: unknown) {
  return (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && JSON.stringify(e.meta ?? {}).includes('live'))
    || (e instanceof Error && e.message.includes('payments_one_live_per_installment'));
}

const PAYMENT_INCLUDE = {
  customer: { select: { id: true, name: true, customerNumber: true, mobileNumber: true } },
  subscription: { select: { id: true, subscriptionNumber: true, plan: { select: { id: true, planName: true } } } },
  installment: { select: { installmentNumber: true, dueDate: true } },
} satisfies Prisma.PaymentInclude;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

/**
 * Manual payments (Phase 5). One payment pays exactly one installment, in order.
 * When the business requires verification, a payment counts only once a second
 * staff member verifies it. installments.amount_paid caches VERIFIED payments;
 * a plan whose installments are all paid is completed automatically.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: GoodsPlansService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- reads

  list(tenantId: string, q: ListPaymentsQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const s = q.search?.trim();
    const digits = s?.replace(/\D/g, '') ?? '';
    return this.prisma.withTenant(tenantId, async (tx) => {
      const where: Prisma.PaymentWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(q.mode ? { mode: q.mode } : {}),
        ...(q.subscriptionId ? { subscriptionId: q.subscriptionId } : {}),
        ...(q.planId ? { subscription: { planId: q.planId } } : {}),
        ...(q.from || q.to ? { paidOn: { ...(q.from ? { gte: toDbDate(q.from) } : {}), ...(q.to ? { lte: toDbDate(q.to) } : {}) } } : {}),
        ...(s
          ? {
              OR: [
                { paymentNumber: { contains: s.toUpperCase() } },
                { reference: { contains: s, mode: 'insensitive' } },
                { customer: { name: { contains: s, mode: 'insensitive' } } },
                { customer: { customerNumber: { contains: s.toUpperCase() } } },
                ...(digits.length >= 4 ? [{ customer: { mobileDigits: { contains: digits.slice(-10) } } }] : []),
              ],
            }
          : {}),
      };
      const [total, rows] = await Promise.all([
        tx.payment.count({ where }),
        tx.payment.findMany({ where, include: PAYMENT_INCLUDE, orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      ]);
      const names = await this.staffNames(tx, rows.flatMap((r) => [r.recordedBy, r.verifiedBy, r.closedBy]));
      return { items: rows.map((r) => present(r, names)), page, pageSize, total };
    });
  }

  summary(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const monthStart = `${today.slice(0, 7)}-01`;
      const sum = (where: Prisma.PaymentWhereInput) => tx.payment.aggregate({ where, _sum: { amount: true }, _count: { _all: true } });
      const [day, month, pending, settings] = await Promise.all([
        sum({ status: 'VERIFIED', paidOn: toDbDate(today) }),
        sum({ status: 'VERIFIED', paidOn: { gte: toDbDate(monthStart) } }),
        sum({ status: 'PENDING_VERIFICATION' }),
        tx.tenantSettings.findUnique({ where: { tenantId }, select: { requirePaymentVerification: true } }),
      ]);
      const pack = (a: { _sum: { amount: Prisma.Decimal | null }; _count: { _all: number } }) => ({ amount: money(a._sum.amount ?? new D(0)), count: a._count._all });
      return { today, collectedToday: pack(day), collectedThisMonth: pack(month), pendingVerification: pack(pending), requiresVerification: !!settings?.requirePaymentVerification };
    });
  }

  /** Members with a running plan and the one EMI that can be paid next. */
  collectable(tenantId: string, q: CollectableQuery) {
    const s = q.search?.trim();
    const digits = s?.replace(/\D/g, '') ?? '';
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const subs = await tx.subscription.findMany({
        where: {
          status: { in: [...PAYABLE] },
          ...(q.subscriptionId ? { id: q.subscriptionId } : {}),
          ...(s
            ? {
                OR: [
                  { subscriptionNumber: { contains: s.toUpperCase() } },
                  { customer: { name: { contains: s, mode: 'insensitive' } } },
                  { customer: { customerNumber: { contains: s.toUpperCase() } } },
                  ...(digits.length >= 4 ? [{ customer: { mobileDigits: { contains: digits.slice(-10) } } }] : []),
                ],
              }
            : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        include: {
          customer: { select: { id: true, name: true, customerNumber: true, mobileNumber: true } },
          plan: { select: { planName: true } },
          installments: { orderBy: { installmentNumber: 'asc' }, include: { payments: { where: { status: { in: LIVE } }, select: { id: true, status: true, paymentNumber: true } } } },
        },
      });
      return {
        today,
        items: subs.map((sub) => {
          const pending = sub.installments.flatMap((i) => i.payments.filter((p) => p.status === 'PENDING_VERIFICATION').map((p) => ({ paymentNumber: p.paymentNumber, installmentNumber: i.installmentNumber })));
          const payable = payableInstallments(sub.installments);
          const next = payable[0];
          const upcoming = next ? null : nextPayable(sub.installments);
          const paid = sub.installments.filter((i) => i.status !== 'WAIVED' && i.amountPaid.gte(i.amountDue)).length;
          return {
            subscriptionId: sub.id,
            subscriptionNumber: sub.subscriptionNumber,
            status: sub.status,
            planName: sub.plan.planName,
            customer: sub.customer,
            installmentsPaid: paid,
            installmentCount: sub.installments.length,
            pending,
            next: next ? emi(next) : null,
            /** Every EMI that can be paid now, oldest first (arrears, this month and future months). */
            payable: payable.map(emi),
            /** The first unpaid EMI when none can be paid now (e.g. one awaits verification). */
            upcoming: upcoming ? emi(upcoming) : null,
          };
        }),
      };
    });
  }

  // ---------------------------------------------------------------- writes

  async record(auth: AuthContext, dto: RecordPaymentDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    const ids = dto.installmentIds ?? (dto.installmentId ? [dto.installmentId] : []);
    if (!ids.length || new Set(ids).size !== ids.length) throw new BadRequestException('Choose the EMIs to pay');
    /** One retry-safe key per payment row: the first EMI uses the key itself. */
    const keyFor = (n: number) => (dto.idempotencyKey ? (n === 0 ? dto.idempotencyKey : `${dto.idempotencyKey}~${n + 1}`) : null);
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        if (dto.idempotencyKey) {
          const keys = ids.map((_, n) => keyFor(n)!);
          const prior = await tx.payment.findMany({ where: { tenantId, idempotencyKey: { in: keys } }, include: PAYMENT_INCLUDE });
          if (prior.length) {
            if (prior.length !== ids.length || prior.some((p) => !ids.includes(p.installmentId))) throw new ConflictException('This request key was already used for a different payment');
            return this.batch(tx, prior);
          }
        }
        const sub = await tx.subscription.findUnique({
          where: { id: dto.subscriptionId },
          include: { installments: { orderBy: { installmentNumber: 'asc' }, include: { payments: { where: { status: { in: LIVE } }, select: { id: true } } } } },
        });
        if (!sub) throw new NotFoundException('Subscription not found');
        if (!(PAYABLE as readonly string[]).includes(sub.status)) {
          throw new BadRequestException({ message: `Payments can be recorded only on running plans (this one is ${sub.status.toLowerCase().replace('_', ' ')}).`, code: 'subscription_not_payable' });
        }
        const insts: (typeof sub.installments)[number][] = [];
        for (const id of ids) {
          const inst = sub.installments.find((i) => i.id === id);
          if (!inst) throw new NotFoundException('Installment not found');
          insts.push(inst);
        }
        insts.sort((a, b) => a.installmentNumber - b.installmentNumber);
        for (const inst of insts) {
          if (inst.payments.length || inst.amountPaid.gte(inst.amountDue)) {
            throw new ConflictException({ message: `EMI ${inst.installmentNumber} is already paid or has a payment awaiting verification.`, code: 'installment_already_paid' });
          }
        }
        // EMIs are paid in order: the chosen ones must be the first N unpaid ones...
        const run = sub.installments.filter((i) => i.status !== 'WAIVED' && i.amountPaid.lt(i.amountDue) && i.payments.length === 0);
        const gap = run.slice(0, insts.length).find((r, n) => insts[n]!.id !== r.id);
        if (gap) {
          throw new BadRequestException({ message: `Pay EMI ${gap.installmentNumber} first: EMIs are paid in order.`, code: 'pay_in_order', details: { installmentNumber: gap.installmentNumber } });
        }
        // Future EMIs may be paid in advance, so there is no upper date limit.
        const today = await this.plans.today(tx, tenantId);
        if (!isIsoDate(dto.paidOn) || dto.paidOn > today) throw new BadRequestException({ message: 'The payment date cannot be in the future.', code: 'paid_on_invalid' });

        const settings = await tx.tenantSettings.findUnique({ where: { tenantId }, select: { requirePaymentVerification: true } });
        const status: PaymentStatus = settings?.requirePaymentVerification ? 'PENDING_VERIFICATION' : 'VERIFIED';
        const created: string[] = [];
        for (const [n, inst] of insts.entries()) {
          const amount = inst.amountDue.minus(inst.amountPaid);
          const payment = await tx.payment.create({
            data: {
              tenantId,
              paymentNumber: await nextTenantNumber(tx, tenantId, 'payment', 'PAY'),
              subscriptionId: sub.id,
              installmentId: inst.id,
              customerId: sub.customerId,
              amount,
              mode: dto.mode,
              paidOn: toDbDate(dto.paidOn),
              reference: dto.reference ?? null,
              notes: dto.notes ?? null,
              status,
              recordedBy: auth.userId,
              ...(status === 'VERIFIED' ? { verifiedBy: auth.userId, verifiedAt: new Date() } : {}),
              idempotencyKey: keyFor(n),
            },
          });
          created.push(payment.id);
          if (status === 'VERIFIED') await this.applyPaid(tx, sub.id, inst.id, amount, today);
          await this.audit.tenant(tx, tenantId, {
            actorId: auth.userId, action: 'payment.record', entityType: 'payment', entityId: payment.id,
            newValues: { paymentNumber: payment.paymentNumber, subscriptionId: sub.id, installmentNumber: inst.installmentNumber, amount: money(amount), mode: dto.mode, status, emisInRequest: insts.length },
            ipAddress: ip,
          });
        }
        return this.batch(tx, await tx.payment.findMany({ where: { id: { in: created } }, include: PAYMENT_INCLUDE }));
      });
    } catch (e) {
      if (liveViolation(e)) throw new ConflictException({ message: 'This EMI is already paid or has a payment awaiting verification.', code: 'installment_already_paid' });
      throw e;
    }
  }

  /** The first payment at the top level (single-EMI callers), plus every payment of the request and their total. */
  private async batch(tx: Tx, rows: PaymentRow[]) {
    const sorted = [...rows].sort((a, b) => a.installment.installmentNumber - b.installment.installmentNumber);
    const names = await this.staffNames(tx, sorted.flatMap((r) => [r.recordedBy, r.verifiedBy, r.closedBy]));
    const payments = sorted.map((r) => present(r, names));
    return { ...payments[0]!, payments, totalAmount: money(sorted.reduce((a, r) => a.plus(r.amount), new D(0))) };
  }

  verify(auth: AuthContext, id: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const p = await this.mustGet(tx, id);
      if (p.status !== 'PENDING_VERIFICATION') throw new ConflictException({ message: 'Only payments awaiting verification can be verified.', code: 'invalid_transition' });
      if (p.recordedBy === auth.userId) {
        throw new ForbiddenException({ message: 'Another staff member must verify a payment you recorded.', code: 'verify_own_payment' });
      }
      const today = await this.plans.today(tx, tenantId);
      await this.moveStatus(tx, p.id, 'PENDING_VERIFICATION', { status: 'VERIFIED', verifiedBy: auth.userId, verifiedAt: new Date() });
      await this.applyPaid(tx, p.subscriptionId, p.installmentId, p.amount, today);
      await this.audit.tenant(tx, tenantId, { actorId: auth.userId, action: 'payment.verify', entityType: 'payment', entityId: p.id, oldValues: { status: p.status }, newValues: { status: 'VERIFIED' }, ipAddress: ip });
      return this.get(tx, p.id);
    });
  }

  reject(auth: AuthContext, id: string, reason: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const p = await this.mustGet(tx, id);
      if (p.status !== 'PENDING_VERIFICATION') throw new ConflictException({ message: 'Only payments awaiting verification can be rejected. Reverse a verified payment instead.', code: 'invalid_transition' });
      await this.moveStatus(tx, p.id, 'PENDING_VERIFICATION', { status: 'REJECTED', closedBy: auth.userId, closedAt: new Date(), closedReason: reason });
      await this.audit.tenant(tx, tenantId, { actorId: auth.userId, action: 'payment.reject', entityType: 'payment', entityId: p.id, oldValues: { status: p.status }, newValues: { status: 'REJECTED', reason }, ipAddress: ip });
      return this.get(tx, p.id);
    });
  }

  /** Undoes a verified payment (wrong amount, bounced cheque...). The EMI becomes unpaid again. */
  reverse(auth: AuthContext, id: string, reason: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const p = await this.mustGet(tx, id);
      if (p.status !== 'VERIFIED') throw new ConflictException({ message: 'Only verified payments can be reversed.', code: 'invalid_transition' });
      const owner = await tx.subscription.findUniqueOrThrow({ where: { id: p.subscriptionId }, select: { status: true, deliveredAt: true } });
      if (owner.deliveredAt) throw new ConflictException({ message: 'The goods for this plan are already delivered. Undo the delivery before reversing a payment.', code: 'already_delivered' });
      if (owner.status === 'PARTIALLY_COMPLETED') throw new ConflictException({ message: 'This plan was closed early. Reopen it before reversing a payment.', code: 'invalid_transition' });
      await this.moveStatus(tx, p.id, 'VERIFIED', { status: 'REVERSED', closedBy: auth.userId, closedAt: new Date(), closedReason: reason });
      await tx.installment.update({ where: { id: p.installmentId }, data: { amountPaid: { decrement: p.amount } } });
      // A completed plan with an unpaid EMI again is running again.
      const sub = await tx.subscription.findUniqueOrThrow({ where: { id: p.subscriptionId }, select: { status: true, customerId: true } });
      if (sub.status === 'COMPLETED') {
        const open = await tx.subscription.count({ where: { customerId: sub.customerId, id: { not: p.subscriptionId }, status: { in: ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED'] } } });
        if (open) throw new ConflictException({ message: 'The member has joined another plan since this one completed, so this payment cannot be reversed here. Contact support.', code: 'customer_has_open_plan' });
        await tx.subscription.update({ where: { id: p.subscriptionId }, data: { status: 'ACTIVE', completionDate: null } });
      }
      await this.audit.tenant(tx, tenantId, { actorId: auth.userId, action: 'payment.reverse', entityType: 'payment', entityId: p.id, oldValues: { status: p.status }, newValues: { status: 'REVERSED', reason, amount: money(p.amount) }, ipAddress: ip });
      return this.get(tx, p.id);
    });
  }

  // ---------------------------------------------------------------- internals

  /** Adds a verified amount to the installment; completes the plan when every EMI is paid. */
  private async applyPaid(tx: Tx, subscriptionId: string, installmentId: string, amount: Prisma.Decimal, today: IsoDate) {
    await tx.installment.update({ where: { id: installmentId }, data: { amountPaid: { increment: amount } } });
    const rows = await tx.installment.findMany({ where: { subscriptionId }, select: { amountDue: true, amountPaid: true, status: true } });
    if (rows.every((r) => r.status === 'WAIVED' || r.amountPaid.gte(r.amountDue))) {
      await tx.subscription.updateMany({ where: { id: subscriptionId, status: { in: [...PAYABLE] } }, data: { status: 'COMPLETED', completionDate: toDbDate(today) } });
    }
  }

  /** Optimistic status move: fails if someone else changed the payment meanwhile. */
  private async moveStatus(tx: Tx, id: string, from: PaymentStatus, data: Prisma.PaymentUncheckedUpdateManyInput) {
    const r = await tx.payment.updateMany({ where: { id, status: from }, data });
    if (r.count !== 1) throw new ConflictException({ message: 'This payment was changed by someone else. Refresh and try again.', code: 'invalid_transition' });
  }

  private async mustGet(tx: Tx, id: string) {
    const p = await tx.payment.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Payment not found');
    return p;
  }

  private async get(tx: Tx, id: string) {
    const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: PAYMENT_INCLUDE });
    return present(p, await this.staffNames(tx, [p.recordedBy, p.verifiedBy, p.closedBy]));
  }

  private async staffNames(tx: Tx, ids: (string | null)[]) {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return new Map<string, string>();
    const users = await tx.platformUser.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}

/** The oldest installment that is neither paid nor waived and has no live payment. */
function nextPayable<T extends { amountDue: Prisma.Decimal; amountPaid: Prisma.Decimal; status: string; payments: unknown[] }>(rows: T[]): T | null {
  return rows.find((i) => i.status !== 'WAIVED' && i.amountPaid.lt(i.amountDue) && i.payments.length === 0) ?? null;
}

function emi(i: { id: string; installmentNumber: number; dueDate: Date; amountDue: Prisma.Decimal; amountPaid: Prisma.Decimal }) {
  return { installmentId: i.id, installmentNumber: i.installmentNumber, dueDate: fromDbDate(i.dueDate), amount: money(i.amountDue.minus(i.amountPaid)) };
}

function present(p: PaymentRow, names: Map<string, string>) {
  const who = (id: string | null) => (id ? { id, name: names.get(id) ?? null } : null);
  return {
    id: p.id,
    paymentNumber: p.paymentNumber,
    status: p.status,
    amount: money(p.amount),
    mode: p.mode,
    paidOn: fromDbDate(p.paidOn),
    reference: p.reference,
    notes: p.notes,
    customer: p.customer,
    subscription: { id: p.subscription.id, subscriptionNumber: p.subscription.subscriptionNumber, planId: p.subscription.plan.id, planName: p.subscription.plan.planName },
    installment: { installmentNumber: p.installment.installmentNumber, dueDate: fromDbDate(p.installment.dueDate) },
    recordedBy: who(p.recordedBy),
    verifiedBy: who(p.verifiedBy),
    verifiedAt: p.verifiedAt,
    closedBy: who(p.closedBy),
    closedAt: p.closedAt,
    closedReason: p.closedReason,
    createdAt: p.createdAt,
  };
}
