import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ResolvedTenant } from '../../common/types/request-context';
import { nextTenantNumber } from '../../common/utils/sequences';
import { PrismaService, Tx } from '../../database/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { registrationSource } from '../customers/customer-registration.service';
import { findCustomerByMobile, isMobileTaken, mobileKey } from '../customers/mobile';
import { MemberLookupDto, QuickJoinDto } from './dto/membership.dto';
import { OPEN_SUBSCRIPTION_STATUSES, SubscriptionsService } from './subscriptions.service';

/** "cus000123", "CUS 123" -> "CUS-000123" (the format nextTenantNumber issues). */
export function normalizeMemberId(id: string) {
  const m = /^([A-Za-z]{2,6})[- ]?(\d{1,10})$/.exec(id.trim());
  return m ? `${m[1]!.toUpperCase()}-${m[2]!.padStart(6, '0')}` : id.trim().toUpperCase();
}

const maskMobile = (m: string | null) => (m ? `${'•'.repeat(Math.max(0, m.replace(/\D/g, '').length - 4))}${m.replace(/\D/g, '').slice(-4)}` : null);

const NOT_FOUND = { message: 'We could not find a member with that ID and mobile number. Check both and try again.', code: 'member_not_found' };
const MOBILE_TAKEN = {
  message: 'This mobile number is already registered with us. Check your plan with your member ID, or contact the business to join another plan.',
  code: 'mobile_registered',
};

function uniqueViolation(e: unknown, name: string) {
  return (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002' && JSON.stringify(e.meta ?? {}).includes(name))
    || (e instanceof Error && e.message.includes(name));
}

/**
 * Account-free membership for customers: quick sign-up (details + plan, no password)
 * and looking up one's plan with member ID + mobile number.
 *
 * Privacy: the member ID is only ever returned to the person who just signed up
 * (or a retry of that exact request). Signing up with an already-registered mobile
 * never reveals that customer's ID, so knowing someone's phone number is not enough
 * to see their payments.
 */
@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly subs: SubscriptionsService,
    private readonly audit: AuditService,
  ) {}

  async quickJoin(tenant: ResolvedTenant, dto: QuickJoinDto, ip: string | null) {
    try {
      return await this.prisma.withTenant(tenant.id, async (tx) => {
        const settings = await tx.tenantSettings.findUnique({ where: { tenantId: tenant.id } });
        if (!settings?.allowCustomerRegistration) {
          throw new ForbiddenException({ message: 'This business is not accepting online sign-ups right now.', code: 'registration_closed' });
        }
        const key = mobileKey(dto.mobileNumber);
        if (key.length < 7) throw new BadRequestException({ message: 'Enter a valid mobile number', code: 'mobile_invalid' });

        // A retry of the same request (same client key) gets the same answer.
        if (dto.idempotencyKey) {
          const prior = await tx.subscription.findUnique({
            where: { tenantId_idempotencyKey: { tenantId: tenant.id, idempotencyKey: dto.idempotencyKey } },
            select: { customerId: true, planId: true, customer: { select: { mobileDigits: true } } },
          });
          if (prior) {
            if (prior.planId !== dto.planId || prior.customer.mobileDigits?.slice(-10) !== key) {
              throw new ConflictException('This request was already used for a different sign-up.');
            }
            return this.memberView(tx, tenant.id, prior.customerId);
          }
        }

        if (await findCustomerByMobile(tx, dto.mobileNumber)) throw new ConflictException(MOBILE_TAKEN);
        const email = dto.email?.toLowerCase() ?? null;
        if (email && (await tx.customer.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } }, select: { id: true } }))) {
          throw new ConflictException({ message: 'This email is already registered with us. Leave it empty or use another one.', code: 'email_registered' });
        }

        const customer = await tx.customer.create({
          data: {
            tenantId: tenant.id,
            customerNumber: await nextTenantNumber(tx, tenant.id, 'customer', 'CUS'),
            name: dto.name,
            email,
            mobileNumber: dto.mobileNumber,
            address: dto.address || null,
            city: dto.city || null,
            state: dto.state || null,
            postalCode: dto.postalCode || null,
            status: settings.requireCustomerApproval ? 'PENDING_APPROVAL' : 'ACTIVE',
            registrationSource: registrationSource(tenant),
          },
        });
        await this.audit.tenant(tx, tenant.id, {
          actorId: customer.id, action: 'customer.quick_join', entityType: 'customer', entityId: customer.id,
          newValues: { customerNumber: customer.customerNumber, status: customer.status, source: customer.registrationSource, planId: dto.planId }, ipAddress: ip,
        });
        // Same transaction: if the plan cannot be joined (closed, paused...), no customer is left behind.
        await this.subs.createInTx(tx, tenant.id, {
          customerId: customer.id,
          planId: dto.planId,
          source: 'CUSTOMER_PORTAL',
          actorId: customer.id,
          idempotencyKey: dto.idempotencyKey,
          termsAccepted: true,
          ip,
        });
        return this.memberView(tx, tenant.id, customer.id);
      });
    } catch (e) {
      // Concurrent sign-ups with the same number / email: the database keeps one.
      if (isMobileTaken(e)) throw new ConflictException(MOBILE_TAKEN);
      if (uniqueViolation(e, 'email')) throw new ConflictException({ message: 'This email is already registered with us.', code: 'email_registered' });
      throw e;
    }
  }

  lookup(tenantId: string, dto: MemberLookupDto) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM customers
         WHERE customer_number = ${normalizeMemberId(dto.memberId)}
           AND right(mobile_digits, 10) = ${mobileKey(dto.mobileNumber)}
         LIMIT 1`;
      if (!rows.length) throw new NotFoundException(NOT_FOUND);
      return this.memberView(tx, tenantId, rows[0]!.id);
    });
  }

  /** What a member sees: their current plan (or latest), its EMIs and payments. No staff-only data. */
  private async memberView(tx: Tx, tenantId: string, customerId: string) {
    const c = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { customerNumber: true, name: true, mobileNumber: true, status: true } });
    const subs = await tx.subscription.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, status: true, subscriptionNumber: true, applicationDate: true, completionDate: true, plan: { select: { planName: true } } },
    });
    const current = subs.find((s) => OPEN_SUBSCRIPTION_STATUSES.includes(s.status)) ?? subs[0];
    const d = current ? await this.subs.detail(tx, tenantId, current.id) : null;
    return {
      member: { memberId: c.customerNumber, name: c.name, mobile: maskMobile(c.mobileNumber), status: c.status },
      plan: d && {
        subscriptionNumber: d.subscriptionNumber,
        status: d.status,
        statusReason: d.statusReason,
        applicationDate: d.applicationDate,
        activationDate: d.activationDate,
        startDate: d.startDate,
        maturityDate: d.maturityDate,
        planName: d.plan.planName,
        terms: d.terms,
        summary: d.summary,
        installments: d.installments,
      },
      history: subs.filter((s) => s.id !== current?.id).map((s) => ({ subscriptionNumber: s.subscriptionNumber, planName: s.plan.planName, status: s.status })),
      today: d?.today ?? null,
    };
  }
}
