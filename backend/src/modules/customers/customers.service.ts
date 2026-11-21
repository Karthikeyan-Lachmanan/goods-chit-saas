import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CustomerStatus, Prisma } from '@prisma/client';
import type { AuthContext } from '../../common/types/request-context';
import { resolveDateRange, zonedDayStart } from '../../common/utils/date-filters';
import { nextTenantNumber } from '../../common/utils/sequences';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { assertMobileFree } from './mobile';
import { CreateCustomerDto, ListCustomersQuery, SetCustomerStatusDto, UpdateCustomerDto, UpdateOwnProfileDto } from './dto/customer.dto';

/** Never returns password hashes or lockout internals. */
export const CUSTOMER_SELECT = {
  id: true, customerNumber: true, name: true, email: true, emailVerifiedAt: true, mobileNumber: true, address: true,
  city: true, state: true, postalCode: true, status: true, registrationSource: true, approvedAt: true, approvedBy: true,
  statusReason: true, createdAt: true, updatedAt: true,
} satisfies Prisma.CustomerSelect;

/** Staff-side customer management and the approval workflow (spec 4.6, 11). */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** @param opts.withPlans include each customer's current chit plan memberships (needs subscription.view). */
  list(tenantId: string, q: ListCustomersQuery, opts: { withPlans?: boolean } = {}) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const s = q.search?.trim();
    const digits = s?.replace(/\D/g, '') ?? '';
    const range = resolveDateRange(q);
    return this.prisma.withTenant(tenantId, async (tx) => {
      const tz = (await tx.tenantSettings.findUnique({ where: { tenantId }, select: { timezone: true } }))?.timezone ?? 'Asia/Kolkata';
      const where: Prisma.CustomerWhereInput = {
        ...(q.status ? { status: q.status } : {}),
        ...(range
          ? { createdAt: { ...(range.gte ? { gte: zonedDayStart(range.gte, tz) } : {}), ...(range.lt ? { lt: zonedDayStart(range.lt, tz) } : {}) } }
          : {}),
        ...(s
          ? {
              OR: [
                { name: { contains: s, mode: 'insensitive' } },
                { email: { contains: s.toLowerCase() } },
                { customerNumber: { contains: s.toUpperCase() } },
                { mobileNumber: { contains: s } },
                ...(digits.length >= 4 ? [{ mobileDigits: { contains: digits.slice(-10) } }] : []),
              ],
            }
          : {}),
      };
      const [total, items] = await Promise.all([
        tx.customer.count({ where }),
        tx.customer.findMany({ where, select: CUSTOMER_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      ]);
      if (!opts.withPlans || !items.length) return { items, page, pageSize, total };
      // Current memberships only: rejected / cancelled applications are history, not plans.
      const subs = await tx.subscription.findMany({
        where: { customerId: { in: items.map((c) => c.id) }, status: { in: ['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEFAULTED', 'COMPLETED'] } },
        select: { id: true, customerId: true, planId: true, status: true, subscriptionNumber: true, plan: { select: { planName: true } } },
        orderBy: { createdAt: 'asc' },
      });
      return {
        items: items.map((c) => ({
          ...c,
          plans: subs
            .filter((s) => s.customerId === c.id)
            .map((s) => ({ subscriptionId: s.id, subscriptionNumber: s.subscriptionNumber, planId: s.planId, planName: s.plan.planName, status: s.status })),
        })),
        page,
        pageSize,
        total,
      };
    });
  }

  stats(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const rows = await tx.customer.groupBy({ by: ['status'], _count: { _all: true } });
      const unverified = await tx.customer.count({ where: { emailVerifiedAt: null, status: { in: ['ACTIVE', 'PENDING_APPROVAL'] } } });
      const byStatus = Object.fromEntries(Object.values(CustomerStatus).map((s) => [s, 0])) as Record<CustomerStatus, number>;
      for (const r of rows) byStatus[r.status] = r._count._all;
      return { total: rows.reduce((n, r) => n + r._count._all, 0), byStatus, unverifiedEmail: unverified };
    });
  }

  get(tenantId: string, id: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const c = await tx.customer.findUnique({ where: { id }, select: CUSTOMER_SELECT });
      if (!c) throw new NotFoundException('Customer not found');
      const verificationHistory = await tx.customerVerificationLog.findMany({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: { id: true, eventType: true, eventStatus: true, createdAt: true },
      });
      return { ...c, verificationHistory };
    });
  }

  /** Staff-created customers are active immediately; email stays unverified and no password is set. */
  create(auth: AuthContext, dto: CreateCustomerDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const email = dto.email?.toLowerCase() ?? null;
      if (email && (await tx.customer.findUnique({ where: { tenantId_email: { tenantId, email } }, select: { id: true } }))) {
        throw new ConflictException('A customer with this email already exists');
      }
      await assertMobileFree(tx, dto.mobileNumber, { forStaff: true });
      const c = await tx.customer.create({
        data: {
          tenantId,
          customerNumber: await nextTenantNumber(tx, tenantId, 'customer', 'CUS'),
          email,
          name: dto.name,
          mobileNumber: dto.mobileNumber,
          address: dto.address || null,
          city: dto.city || null,
          state: dto.state || null,
          postalCode: dto.postalCode || null,
          status: 'ACTIVE',
          registrationSource: 'STAFF',
          approvedAt: new Date(),
          approvedBy: auth.userId,
        },
        select: CUSTOMER_SELECT,
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'customer.create', entityType: 'customer', entityId: c.id, newValues: { customerNumber: c.customerNumber, email }, ipAddress: ip,
      });
      return c;
    });
  }

  update(auth: AuthContext, id: string, dto: UpdateCustomerDto, ip: string | null) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const before = await this.mustGet(tx, id);
      const email = dto.email?.toLowerCase();
      const emailChanged = !!email && email !== before.email;
      if (dto.mobileNumber) await assertMobileFree(tx, dto.mobileNumber, { exceptId: id, forStaff: true });
      const after = await tx.customer.update({
        where: { id },
        // A new address has not been proven: verification starts over.
        data: { ...dto, email, ...(emailChanged ? { emailVerifiedAt: null } : {}) },
        select: CUSTOMER_SELECT,
      });
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action: 'customer.update', entityType: 'customer', entityId: id,
        oldValues: pick(before, Object.keys(dto)), newValues: pick(after, Object.keys(dto)), ipAddress: ip,
      });
      return after;
    });
  }

  updateOwnProfile(tenantId: string, customerId: string, dto: UpdateOwnProfileDto, ip: string | null) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const before = await this.mustGet(tx, customerId);
      if (dto.mobileNumber) await assertMobileFree(tx, dto.mobileNumber, { exceptId: customerId });
      const after = await tx.customer.update({ where: { id: customerId }, data: dto, select: CUSTOMER_SELECT });
      await this.audit.tenant(tx, tenantId, {
        actorId: customerId, action: 'customer.profile_update', entityType: 'customer', entityId: customerId,
        oldValues: pick(before, Object.keys(dto)), newValues: pick(after, Object.keys(dto)), ipAddress: ip,
      });
      return after;
    });
  }

  approve(auth: AuthContext, id: string, ip: string | null) {
    return this.transition(auth, id, ['PENDING_APPROVAL'], 'ACTIVE', 'customer.approve', null, ip, { approvedAt: new Date(), approvedBy: auth.userId });
  }

  reject(auth: AuthContext, id: string, reason: string, ip: string | null) {
    return this.transition(auth, id, ['PENDING_APPROVAL'], 'REJECTED', 'customer.reject', reason, ip);
  }

  setStatus(auth: AuthContext, id: string, dto: SetCustomerStatusDto, ip: string | null) {
    return dto.status === 'SUSPENDED'
      ? this.transition(auth, id, ['ACTIVE', 'PENDING_APPROVAL'], 'SUSPENDED', 'customer.suspend', dto.reason, ip)
      : this.transition(auth, id, ['SUSPENDED'], 'ACTIVE', 'customer.reactivate', dto.reason, ip);
  }

  private transition(
    auth: AuthContext,
    id: string,
    from: CustomerStatus[],
    to: CustomerStatus,
    action: string,
    reason: string | null,
    ip: string | null,
    extra: Prisma.CustomerUpdateInput = {},
  ) {
    const tenantId = auth.tenantId!;
    return this.prisma.withTenant(tenantId, async (tx) => {
      const before = await this.mustGet(tx, id);
      if (!from.includes(before.status)) {
        throw new BadRequestException({ message: `Cannot change a ${before.status.toLowerCase().replace('_', ' ')} customer to ${to.toLowerCase()}`, code: 'invalid_transition' });
      }
      const after = await tx.customer.update({ where: { id }, data: { status: to, statusReason: reason, ...extra }, select: CUSTOMER_SELECT });
      if (to === 'SUSPENDED' || to === 'REJECTED') {
        // Lose access immediately.
        await tx.authSession.updateMany({ where: { customerId: id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: `customer_${to.toLowerCase()}` } });
      }
      await this.audit.tenant(tx, tenantId, {
        actorId: auth.userId, action, entityType: 'customer', entityId: id,
        oldValues: { status: before.status }, newValues: { status: to, reason }, ipAddress: ip,
      });
      return after;
    });
  }

  private async mustGet(tx: Tx, id: string) {
    const c = await tx.customer.findUnique({ where: { id }, select: CUSTOMER_SELECT });
    if (!c) throw new NotFoundException('Customer not found');
    return c;
  }
}

function pick(o: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
}
