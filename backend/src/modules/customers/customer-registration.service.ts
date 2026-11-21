import { ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { CustomerStatus, RegistrationSource } from '@prisma/client';
import type { ResolvedTenant } from '../../common/types/request-context';
import { nextTenantNumber } from '../../common/utils/sequences';
import { PrismaService } from '../../database/prisma.service';
import type { DispatchResult } from '../../email/email.service';
import { AuditService } from '../audit-logs/audit.service';
import { PasswordService } from '../authentication/password.service';
import { IssuedTokens, TokenService } from '../authentication/token.service';
import { CustomerVerificationService } from '../customer-verification/customer-verification.service';
import { TenantBrandingService } from '../tenant-settings/tenant-branding.service';
import { RegisterCustomerDto } from './dto/customer.dto';
import { assertMobileFree } from './mobile';

export interface RegistrationResult {
  customerNumber: string;
  email: string;
  status: CustomerStatus;
  emailVerified: boolean;
  /** Present when an OTP was required: what happened to the email. */
  otpDelivery?: DispatchResult | 'rate_limited';
  /** Signed in straight away when no verification step is pending. */
  session?: IssuedTokens;
}

export function registrationSource(tenant: ResolvedTenant): RegistrationSource {
  if (tenant.source === 'central-portal') return 'CENTRAL_PORTAL';
  return tenant.domainType === 'CUSTOM_DOMAIN' ? 'CUSTOM_DOMAIN' : 'TENANT_SUBDOMAIN';
}

/**
 * The single registration service behind every entry point (central portal,
 * tenant subdomain, custom domain - spec 4.1). The tenant's own settings decide
 * the path: email verification (OTP) and/or staff approval.
 */
@Injectable()
export class CustomerRegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly verification: CustomerVerificationService,
    private readonly branding: TenantBrandingService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async register(tenant: ResolvedTenant, dto: RegisterCustomerDto, client: { ip: string | null; userAgent?: string | null }): Promise<RegistrationResult> {
    const policy = await this.branding.load(tenant.id);
    if (!policy.allowCustomerRegistration) {
      throw new ForbiddenException({ message: 'This business is not accepting online registrations right now.', code: 'registration_closed' });
    }
    const email = dto.email.toLowerCase();
    const passwordHash = await this.passwords.hash(dto.password);
    const profile = {
      name: dto.name,
      mobileNumber: dto.mobileNumber,
      address: dto.address || null,
      city: dto.city || null,
      state: dto.state || null,
      postalCode: dto.postalCode || null,
    };
    const initialStatus: CustomerStatus = policy.requireEmailVerification
      ? 'PENDING_VERIFICATION'
      : policy.requireCustomerApproval
        ? 'PENDING_APPROVAL'
        : 'ACTIVE';

    const customer = await this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.customer.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } } });
      if (existing && existing.status !== 'PENDING_VERIFICATION') {
        throw new ConflictException({ message: 'An account with this email already exists. Please sign in instead.', code: 'account_exists' });
      }
      await assertMobileFree(tx, dto.mobileNumber, { exceptId: existing?.id });
      // An unverified registration can be restarted: the details are replaced and a
      // fresh code goes to the (unchanged) email address, so only its owner can finish.
      const saved = existing
        ? await tx.customer.update({ where: { id: existing.id }, data: { ...profile, passwordHash, status: initialStatus } })
        : await tx.customer.create({
            data: {
              tenantId: tenant.id,
              customerNumber: await nextTenantNumber(tx, tenant.id, 'customer', 'CUS'),
              email,
              ...profile,
              passwordHash,
              passwordChangedAt: new Date(),
              status: initialStatus,
              registrationSource: registrationSource(tenant),
            },
          });
      if (!policy.requireEmailVerification) {
        // Verification switched off: recorded as skipped. The email stays UNVERIFIED.
        await this.verification.log(tx, tenant.id, saved.id, email, 'VERIFICATION_SKIPPED', 'TENANT_SETTING', client.ip);
      }
      await this.audit.tenant(tx, tenant.id, {
        actorId: saved.id, action: existing ? 'customer.registration_restarted' : 'customer.registered', entityType: 'customer',
        entityId: saved.id, newValues: { customerNumber: saved.customerNumber, status: saved.status, source: saved.registrationSource }, ipAddress: client.ip,
      });
      return saved;
    });

    const result: RegistrationResult = {
      customerNumber: customer.customerNumber,
      email,
      status: customer.status,
      emailVerified: !!customer.emailVerifiedAt,
    };
    if (customer.status === 'PENDING_VERIFICATION') {
      try {
        result.otpDelivery = (await this.verification.issue(tenant.id, { ...customer, email }, client.ip)).delivery;
      } catch (err) {
        // Cooldown / rate limit: the account exists; the customer can request a code shortly.
        if (!(err instanceof HttpException) || err.getStatus() !== HttpStatus.TOO_MANY_REQUESTS) throw err;
        result.otpDelivery = 'rate_limited';
      }
    } else {
      result.session = await this.tokens.startSession({ subjectId: customer.id, scope: 'customer', tenantId: tenant.id, ...client });
    }
    return result;
  }
}
