import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { resolveDateRange } from '../../common/utils/date-filters';
import { fromDbDate, IsoDate, isIsoDate, toDbDate } from '../../common/utils/dates';
import { nextTenantNumber } from '../../common/utils/sequences';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { enrollmentOpen, GoodsPlansService, VERSION_INCLUDE, versionToConfig } from '../goods-plans/goods-plans.service';
import { evaluatePlan } from '../goods-plans/plan-engine';
import { ListSubscriptionsQuery } from './dto/subscription.dto';
import { presentInstallment, scheduleSummary } from './installment-status';

/** Statuses that count as "the customer's current plan": at most one per customer (DB index subscriptions_one_open_plan). */
export const OPEN_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED'];

/** Plans whose goods can be handed over: fully paid, or closed early. */
export const DELIVERABLE_STATUSES: SubscriptionStatus[] = ['COMPLETED', 'PARTIALLY_COMPLETED'];

export function isOneOpenPlanViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && JSON.stringify(e.meta ?? {}).includes('one_open_plan')
    || (e instanceof Error && e.message.includes('subscriptions_one_open_plan'));
}

export interface CreateInput {
  customerId: string;
  planId: string;
  source: SubscriptionSource;
  actorId: string;
  startDate?: IsoDate;
  idempotencyKey?: string;
  termsAccepted: boolean;
  ip: string | null;
}

const LIST_INCLUDE = {
  customer: { select: { id: true, customerNumber: true, name: true, email: true, mobileNumber: true, status: true } },
  plan: { select: { id: true, planName: true } },
  terms: { select: { agreedTotalValue: true, agreedInstallmentCount: true, agreedInstallmentFrequency: true, termsSnapshot: true } },
  installments: { select: { id: true, installmentNumber: true, dueDate: true, amountDue: true, amountPaid: true, status: true } },
  planVersion: { select: { versionNumber: true } },
} satisfies Prisma.SubscriptionInclude;

type ListRow = Prisma.SubscriptionGetPayload<{ include: typeof LIST_INCLUDE }>;

const graceOf = (snapshot: Prisma.JsonValue | undefined) => Number((snapshot as { config?: { gracePeriodDays?: number } } | null)?.config?.gracePeriodDays ?? 0);

/** Subscriptions (spec 7): creation with frozen terms + explicit installments, approval workflow, listing. */
@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: GoodsPlansService,
    private readonly audit: AuditService,
  ) {}

  /**
   * All steps in one transaction (spec 7.1): resolve customer & plan, select the
   * published version, generate the schedule with the same engine the customer
   * previewed, then write subscription + terms snapshot + goods snapshot +
   * explicit installment rows.
   */
  async create(tenantId: string, input: CreateInput) {
    try {
      return await this.prisma.withTenant(tenantId, (tx) => this.createInTx(tx, tenantId, input));
    } catch (e) {
      // Two concurrent enrolments for the same customer: the database keeps only one.
      if (isOneOpenPlanViolation(e)) throw oneOpenPlanError(input.source);
      throw e;
    }
  }

  /** Same as create(), inside the caller's tenant transaction (quick self sign-up). */
  async createInTx(tx: Tx, tenantId: string, input: CreateInput) {
      if (input.idempotencyKey) {
        const existing = await tx.subscription.findUnique({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey: input.idempotencyKey } } });
        if (existing) {
          if (existing.customerId !== input.customerId || existing.planId !== input.planId) {
            throw new ConflictException('This request key was already used for a different subscription');
          }
          return this.detail(tx, tenantId, existing.id);
        }
      }

      const customer = await tx.customer.findUnique({ where: { id: input.customerId } });
      if (!customer) throw new NotFoundException('Customer not found');
      const allowed = input.source === 'STAFF' ? ['ACTIVE'] : ['ACTIVE', 'PENDING_APPROVAL'];
      if (!allowed.includes(customer.status)) {
        throw new BadRequestException({ message: `This customer's account is ${customer.status.toLowerCase().replace('_', ' ')}.`, code: 'customer_not_eligible' });
      }
      const open = await tx.subscription.findFirst({
        where: { customerId: customer.id, status: { in: OPEN_SUBSCRIPTION_STATUSES } },
        select: { subscriptionNumber: true, status: true, plan: { select: { planName: true } } },
      });
      if (open) throw oneOpenPlanError(input.source, input.source === 'STAFF' ? { name: customer.name, ...open } : undefined);

      const plan = await tx.goodsPlan.findUnique({ where: { id: input.planId }, include: { publishedVersion: { include: VERSION_INCLUDE } } });
      if (!plan || !plan.publishedVersion) throw new NotFoundException('Plan not found');
      if (plan.status !== 'ACTIVE') throw new BadRequestException({ message: 'This plan is not open for enrollment.', code: 'plan_closed' });
      const today = await this.plans.today(tx, tenantId);
      const version = plan.publishedVersion;
      if (!enrollmentOpen(version, today)) throw new BadRequestException({ message: 'Enrollment for this plan is closed.', code: 'enrollment_closed' });

      const config = versionToConfig(version);
      if (input.startDate && !isIsoDate(input.startDate)) throw new BadRequestException('startDate must be a date');
      const anchor = config.scheduleType === 'FROM_ENROLLMENT' ? (input.startDate ?? today) : today;
      const ev = evaluatePlan(config, anchor);
      if (!ev.valid || !ev.firstDueDate || !ev.maturityDate) {
        throw new BadRequestException({ message: 'This plan cannot generate a valid schedule. Please contact the business.', code: 'plan_invalid', details: { issues: ev.issues } });
      }

      // Staff enrolments are active at once; self sign-ups too when the business opted in
      // (only for customers whose account is already active).
      const autoApprove = input.source !== 'STAFF' && customer.status === 'ACTIVE'
        && !!(await tx.tenantSettings.findUnique({ where: { tenantId }, select: { autoApproveApplications: true } }))?.autoApproveApplications;
      const status: SubscriptionStatus = input.source === 'STAFF' || autoApprove ? 'ACTIVE' : 'PENDING_APPROVAL';
      const startDate = config.scheduleType === 'FROM_ENROLLMENT' ? anchor : ev.firstDueDate;
      const sub = await tx.subscription.create({
        data: {
          tenantId,
          subscriptionNumber: await nextTenantNumber(tx, tenantId, 'subscription', 'SUB'),
          customerId: customer.id,
          planId: plan.id,
          planVersionId: version.id,
          status,
          source: input.source,
          applicationDate: toDbDate(today),
          startDate: toDbDate(startDate),
          maturityDate: toDbDate(ev.maturityDate),
          activationDate: status === 'ACTIVE' ? toDbDate(today) : null,
          approvedBy: status === 'ACTIVE' ? input.actorId : null,
          createdBy: input.actorId,
          idempotencyKey: input.idempotencyKey ?? null,
          termsAcceptedAt: input.termsAccepted ? new Date() : null,
        },
      });
      await tx.subscriptionTerms.create({
        data: {
          tenantId,
          subscriptionId: sub.id,
          planVersionId: version.id,
          agreedTotalValue: config.totalValue,
          agreedDurationValue: config.durationValue,
          agreedDurationUnit: config.durationUnit,
          agreedInstallmentFrequency: config.installmentFrequency,
          agreedInstallmentCount: config.installmentCount,
          termsSnapshot: JSON.parse(
            JSON.stringify({
              planName: plan.planName,
              planDescription: plan.description,
              versionNumber: version.versionNumber,
              anchorDate: anchor,
              config,
              schedule: ev.schedule.map(({ installmentNumber, dueDate, amount }) => ({ installmentNumber, dueDate, amount })),
              maturityDate: ev.maturityDate,
              goodsValue: ev.goodsValue,
              bonusAmount: ev.bonusAmount,
              maturityValue: ev.maturityValue,
            }),
          ) as Prisma.InputJsonValue,
        },
      });
      if (version.items.length) {
        await tx.subscriptionItem.createMany({
          data: version.items.map((i, idx) => ({
            tenantId,
            subscriptionId: sub.id,
            sortOrder: idx,
            productId: i.productId,
            productNameSnapshot: i.productNameSnapshot,
            quantity: i.quantity,
            unit: i.unit,
            unitValueSnapshot: i.unitValueSnapshot,
          })),
        });
      }
      await tx.installment.createMany({
        data: ev.schedule.map((r) => ({
          tenantId,
          subscriptionId: sub.id,
          installmentNumber: r.installmentNumber,
          dueDate: toDbDate(r.dueDate),
          amountDue: r.amount,
        })),
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: input.actorId, action: 'subscription.create', entityType: 'subscription', entityId: sub.id,
        newValues: { subscriptionNumber: sub.subscriptionNumber, customerId: customer.id, planId: plan.id, planVersionId: version.id, status, source: input.source },
        ipAddress: input.ip,
      });
      return this.detail(tx, tenantId, sub.id);
  }

  list(tenantId: string, q: ListSubscriptionsQuery, restrictToCustomer?: string) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const range = resolveDateRange(q);
    const dateCol = q.dateField === 'START' ? 'startDate' : 'applicationDate';
    const s = q.search?.trim();
    const where: Prisma.SubscriptionWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.planId ? { planId: q.planId } : {}),
      ...(restrictToCustomer ? { customerId: restrictToCustomer } : q.customerId ? { customerId: q.customerId } : {}),
      ...(range ? { [dateCol]: { ...(range.gte ? { gte: toDbDate(range.gte) } : {}), ...(range.lt ? { lt: toDbDate(range.lt) } : {}) } } : {}),
      ...(s
        ? {
            OR: [
              { subscriptionNumber: { contains: s.toUpperCase() } },
              { customer: { name: { contains: s, mode: 'insensitive' } } },
              { customer: { customerNumber: { contains: s.toUpperCase() } } },
              { customer: { email: { contains: s.toLowerCase() } } },
              // Phone: match on digits so "98765 43210", "+91-98765..." and "9876543210" all find the same customer.
              { customer: { mobileNumber: { contains: s } } },
              ...(s.replace(/\D/g, '').length >= 4 ? [{ customer: { mobileDigits: { contains: s.replace(/\D/g, '').slice(-10) } } }] : []),
            ],
          }
        : {}),
    };
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const [total, rows] = await Promise.all([
        tx.subscription.count({ where }),
        tx.subscription.findMany({ where, include: LIST_INCLUDE, orderBy: [{ applicationDate: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      ]);
      return { items: rows.map((r) => this.listItem(r, today)), page, pageSize, total, today };
    });
  }

  stats(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const today = await this.plans.today(tx, tenantId);
      const monthStart = `${today.slice(0, 7)}-01`;
      const [byStatus, activeValue, thisMonth, overdue] = await Promise.all([
        tx.subscription.groupBy({ by: ['status'], _count: { _all: true } }),
        tx.subscriptionTerms.aggregate({ _sum: { agreedTotalValue: true }, where: { subscription: { status: 'ACTIVE' } } }),
        tx.subscription.count({ where: { applicationDate: { gte: toDbDate(monthStart) } } }),
        tx.installment.count({ where: { subscription: { status: 'ACTIVE' }, dueDate: { lt: toDbDate(today) }, status: { notIn: ['PAID', 'WAIVED'] } } }),
      ]);
      const counts = Object.fromEntries(Object.values(SubscriptionStatus).map((st) => [st, 0])) as Record<SubscriptionStatus, number>;
      for (const r of byStatus) counts[r.status] = r._count._all;
      return {
        total: byStatus.reduce((n, r) => n + r._count._all, 0),
        byStatus: counts,
        activeContractValue: (activeValue._sum.agreedTotalValue ?? new Prisma.Decimal(0)).toFixed(2),
        newThisMonth: thisMonth,
        /** Installments past their due date (before grace) on active subscriptions. */
        installmentsPastDue: overdue,
      };
    });
  }

  get(tenantId: string, id: string, restrictToCustomer?: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      if (restrictToCustomer) {
        const owned = await tx.subscription.count({ where: { id, customerId: restrictToCustomer } });
        if (!owned) throw new NotFoundException('Subscription not found');
      }
      return this.detail(tx, tenantId, id);
    });
  }

  approve(auth: AuthContext, id: string, ip: string | null) {
    return this.transition(auth.tenantId!, auth.userId, id, ['PENDING_APPROVAL'], 'ACTIVE', 'subscription.approve', null, ip, async (tx, sub, today) => {
      const c = await tx.customer.findUniqueOrThrow({ where: { id: sub.customerId }, select: { status: true } });
      if (c.status !== 'ACTIVE') {
        throw new BadRequestException({ message: 'Approve the customer before approving their subscription.', code: 'customer_not_active' });
      }
      return { activationDate: toDbDate(today), approvedBy: auth.userId };
    });
  }

  reject(auth: AuthContext, id: string, reason: string, ip: string | null) {
    return this.transition(auth.tenantId!, auth.userId, id, ['PENDING_APPROVAL'], 'REJECTED', 'subscription.reject', reason, ip);
  }

  cancel(auth: AuthContext, id: string, reason: string, ip: string | null) {
    return this.transition(auth.tenantId!, auth.userId, id, ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED'], 'CANCELLED', 'subscription.cancel', reason, ip);
  }

  /**
   * Close a running plan early ("partially completed"): the member stopped paying,
   * the plan is settled for what was paid and the remaining EMIs are waived.
   */
  closeEarly(auth: AuthContext, id: string, reason: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { id },
        select: { status: true, installments: { select: { id: true, amountDue: true, amountPaid: true, status: true } } },
      });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (!(['ACTIVE', 'DEFAULTED', 'SUSPENDED'] as SubscriptionStatus[]).includes(sub.status)) {
        throw new BadRequestException({ message: `A ${sub.status.toLowerCase().replace('_', ' ')} plan cannot be closed early.`, code: 'invalid_transition' });
      }
      if (await tx.payment.count({ where: { subscriptionId: id, status: 'PENDING_VERIFICATION' } })) {
        throw new ConflictException({ message: 'Verify or reject the payments awaiting verification before closing this plan.', code: 'payments_pending' });
      }
      const paid = sub.installments.filter((i) => i.amountPaid.gte(i.amountDue));
      if (!paid.length) throw new BadRequestException({ message: 'No EMI has been paid on this plan. Cancel it instead.', code: 'nothing_paid' });
      const open = sub.installments.filter((i) => i.status !== 'WAIVED' && i.amountPaid.lt(i.amountDue));
      if (!open.length) throw new BadRequestException({ message: 'Every EMI is already paid.', code: 'invalid_transition' });

      const today = await this.plans.today(tx, tenantId);
      const res = await tx.subscription.updateMany({
        where: { id, status: sub.status },
        data: { status: 'PARTIALLY_COMPLETED', statusReason: reason, completionDate: toDbDate(today) },
      });
      if (res.count !== 1) throw new ConflictException('This subscription was just changed by someone else. Refresh and try again.');
      await tx.installment.updateMany({ where: { id: { in: open.map((i) => i.id) } }, data: { status: 'WAIVED' } });
      const totalPaid = paid.reduce((n, i) => n.plus(i.amountPaid), new Prisma.Decimal(0));
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'subscription.close_early', entityType: 'subscription', entityId: id,
        oldValues: { status: sub.status },
        newValues: { status: 'PARTIALLY_COMPLETED', reason, emisPaid: paid.length, emisWaived: open.length, totalPaid: totalPaid.toFixed(2) },
        ipAddress: ip,
      });
      return this.detail(tx, tenantId, id);
    });
  }

  /** Undo an early close (before delivery): the waived EMIs are payable again. */
  reopen(auth: AuthContext, id: string, reason: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, select: { status: true, deliveredAt: true, customerId: true } });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (sub.status !== 'PARTIALLY_COMPLETED') throw new BadRequestException({ message: 'Only a plan closed early can be reopened.', code: 'invalid_transition' });
      if (sub.deliveredAt) throw new ConflictException({ message: 'The goods are already delivered. Undo the delivery first.', code: 'already_delivered' });
      const other = await tx.subscription.count({ where: { customerId: sub.customerId, id: { not: id }, status: { in: OPEN_SUBSCRIPTION_STATUSES } } });
      if (other) throw new ConflictException({ message: 'The member has joined another plan since, so this one cannot be reopened.', code: 'customer_has_open_plan' });
      const res = await tx.subscription.updateMany({ where: { id, status: 'PARTIALLY_COMPLETED' }, data: { status: 'ACTIVE', statusReason: reason, completionDate: null } });
      if (res.count !== 1) throw new ConflictException('This subscription was just changed by someone else. Refresh and try again.');
      // Only an early close waives EMIs, so every waived EMI here came from it.
      await tx.installment.updateMany({ where: { subscriptionId: id, status: 'WAIVED' }, data: { status: 'UPCOMING' } });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'subscription.reopen', entityType: 'subscription', entityId: id,
        oldValues: { status: 'PARTIALLY_COMPLETED' }, newValues: { status: 'ACTIVE', reason }, ipAddress: ip,
      });
      return this.detail(tx, tenantId, id);
    });
  }

  /** Goods handed over to the member. Only a completed or closed-early plan can be delivered, once. */
  deliver(auth: AuthContext, id: string, note: string | null, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, select: { status: true, deliveredAt: true } });
      if (!sub) throw new NotFoundException('Subscription not found');
      if (!DELIVERABLE_STATUSES.includes(sub.status)) {
        throw new BadRequestException({ message: 'Goods can be marked as delivered only after every EMI is paid, or the plan is closed early.', code: 'not_completed' });
      }
      const res = await tx.subscription.updateMany({
        where: { id, status: { in: DELIVERABLE_STATUSES }, deliveredAt: null },
        data: { deliveredAt: new Date(), deliveredBy: auth.userId, deliveryNote: note },
      });
      if (res.count !== 1) throw new ConflictException({ message: 'These goods are already marked as delivered.', code: 'already_delivered' });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'subscription.deliver', entityType: 'subscription', entityId: id,
        newValues: { delivered: true, note }, ipAddress: ip,
      });
      return this.detail(tx, tenantId, id);
    });
  }

  /** Undo a delivery marked by mistake. */
  undeliver(auth: AuthContext, id: string, reason: string, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id }, select: { deliveredAt: true, deliveryNote: true } });
      if (!sub) throw new NotFoundException('Subscription not found');
      const res = await tx.subscription.updateMany({ where: { id, deliveredAt: { not: null } }, data: { deliveredAt: null, deliveredBy: null, deliveryNote: null } });
      if (res.count !== 1) throw new ConflictException({ message: 'These goods are not marked as delivered.', code: 'not_delivered' });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'subscription.undeliver', entityType: 'subscription', entityId: id,
        oldValues: { deliveredAt: sub.deliveredAt, note: sub.deliveryNote }, newValues: { delivered: false, reason }, ipAddress: ip,
      });
      return this.detail(tx, tenantId, id);
    });
  }

  /** A customer may withdraw an application that has not been approved yet. */
  withdraw(tenantId: string, customerId: string, id: string, ip: string | null) {
    return this.transition(tenantId, customerId, id, ['PENDING_APPROVAL'], 'CANCELLED', 'subscription.withdraw', 'Withdrawn by customer', ip, undefined, customerId);
  }

  // ---------------------------------------------------------------- internals

  private transition(
    tenantId: string,
    actorId: string,
    id: string,
    from: SubscriptionStatus[],
    to: SubscriptionStatus,
    action: string,
    reason: string | null,
    ip: string | null,
    extra?: (tx: Tx, sub: { customerId: string }, today: IsoDate) => Promise<Prisma.SubscriptionUncheckedUpdateInput>,
    /** When a customer acts, the subscription must be theirs (checked before anything is revealed). */
    ownerCustomerId?: string,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const sub = await tx.subscription.findUnique({ where: { id } });
      if (!sub || (ownerCustomerId && sub.customerId !== ownerCustomerId)) throw new NotFoundException('Subscription not found');
      if (!from.includes(sub.status)) {
        throw new BadRequestException({ message: `A ${sub.status.toLowerCase().replace('_', ' ')} subscription cannot be changed to ${to.toLowerCase()}.`, code: 'invalid_transition' });
      }
      const today = await this.plans.today(tx, tenantId);
      const more = extra ? await extra(tx, sub, today) : {};
      // Conditional update guards against two staff acting on the same row at once.
      const res = await tx.subscription.updateMany({ where: { id, status: sub.status }, data: { status: to, statusReason: reason, ...more } as Prisma.SubscriptionUncheckedUpdateManyInput });
      if (res.count !== 1) throw new ConflictException('This subscription was just changed by someone else. Refresh and try again.');
      await this.audit.tenant(tx, tenantId, {
        actorId, action, entityType: 'subscription', entityId: id,
        oldValues: { status: sub.status }, newValues: { status: to, reason }, ipAddress: ip,
      });
      return this.detail(tx, tenantId, id);
    });
  }

  private listItem(r: ListRow, today: IsoDate) {
    const grace = graceOf(r.terms?.termsSnapshot);
    const summary = scheduleSummary(r.installments, grace, today);
    return {
      id: r.id,
      subscriptionNumber: r.subscriptionNumber,
      status: r.status,
      source: r.source,
      applicationDate: fromDbDate(r.applicationDate),
      startDate: fromDbDate(r.startDate),
      maturityDate: fromDbDate(r.maturityDate),
      activationDate: r.activationDate ? fromDbDate(r.activationDate) : null,
      statusReason: r.statusReason,
      completionDate: r.completionDate ? fromDbDate(r.completionDate) : null,
      deliveredAt: r.deliveredAt,
      deliveryNote: r.deliveryNote,
      customer: r.customer,
      plan: { ...r.plan, versionNumber: r.planVersion.versionNumber },
      agreedTotalValue: r.terms?.agreedTotalValue.toFixed(2) ?? null,
      installmentFrequency: r.terms?.agreedInstallmentFrequency ?? null,
      summary,
    };
  }

  async detail(tx: Tx, tenantId: string, id: string) {
    const r = await tx.subscription.findUnique({
      where: { id },
      include: {
        ...LIST_INCLUDE,
        items: { orderBy: { sortOrder: 'asc' } },
        installments: { orderBy: { installmentNumber: 'asc' } },
      },
    });
    if (!r) throw new NotFoundException('Subscription not found');
    const today = await this.plans.today(tx, tenantId);
    const grace = graceOf(r.terms?.termsSnapshot);
    const snapshot = (r.terms?.termsSnapshot ?? {}) as Record<string, unknown>;
    return {
      ...this.listItem(r, today),
      today,
      termsAcceptedAt: r.termsAcceptedAt,
      createdAt: r.createdAt,
      terms: {
        planName: snapshot.planName,
        versionNumber: snapshot.versionNumber,
        config: snapshot.config,
        maturityDate: snapshot.maturityDate,
        goodsValue: snapshot.goodsValue,
        bonusAmount: snapshot.bonusAmount ?? null,
        maturityValue: snapshot.maturityValue ?? null,
      },
      items: r.items.map((i) => ({
        name: i.productNameSnapshot,
        quantity: i.quantity.toFixed(3).replace(/\.?0+$/, ''),
        unit: i.unit,
        unitValue: i.unitValueSnapshot?.toFixed(2) ?? null,
      })),
      installments: r.installments.map((i) => presentInstallment(i, grace, today)),
    };
  }
}

/** A customer can hold only one open plan; staff see which one, customers get a plain message. */
function oneOpenPlanError(source: SubscriptionSource, open?: { name: string; subscriptionNumber: string; status: SubscriptionStatus; plan: { planName: string } }) {
  return new ConflictException({
    message: open
      ? `${open.name} already has an open chit plan (${open.plan.planName}, ${open.subscriptionNumber}, ${open.status.toLowerCase().replace('_', ' ')}). A customer can be in only one plan at a time.`
      : source === 'STAFF'
        ? 'This customer already has an open chit plan. A customer can be in only one plan at a time.'
        : 'You already have an open chit plan. You can join another plan once it completes.',
    code: 'customer_has_open_plan',
  });
}
