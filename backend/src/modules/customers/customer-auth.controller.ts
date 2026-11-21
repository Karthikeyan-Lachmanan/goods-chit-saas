import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { CurrentTenant, TenantPublic } from '../../common/decorators/access.decorators';
import type { ResolvedTenant } from '../../common/types/request-context';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../database/prisma.service';
import { writeSession } from '../authentication/session-cookie';
import { TokenService } from '../authentication/token.service';
import { CustomerVerificationService } from '../customer-verification/customer-verification.service';
import { CustomerRegistrationService } from './customer-registration.service';
import { RegisterCustomerDto, SendOtpDto, VerifyOtpDto } from './dto/customer.dto';

const GENERIC_OTP_MESSAGE = 'If this email needs verification, a new code is on its way.';

/** Customer self-registration and email verification. Tenant comes from the hostname. */
@ApiTags('customer registration')
@Controller()
export class CustomerAuthController {
  constructor(
    private readonly registration: CustomerRegistrationService,
    private readonly verification: CustomerVerificationService,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @TenantPublic()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(['auth/register', 'public/customers/register'])
  async register(@CurrentTenant() tenant: ResolvedTenant, @Body() dto: RegisterCustomerDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { session, ...result } = await this.registration.register(tenant, dto, { ip: req.ip ?? null, userAgent: req.header('user-agent') });
    return { ...result, ...(session ? { session: writeSession(res, this.config, session) } : {}) };
  }

  /** Resend / request a code. Deliberately vague for unknown or already-verified emails. */
  @TenantPublic()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auth/send-email-otp')
  @HttpCode(200)
  async sendOtp(@CurrentTenant() tenant: ResolvedTenant, @Body() dto: SendOtpDto, @Req() req: Request) {
    const email = dto.email.toLowerCase();
    const customer = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.customer.findUnique({ where: { tenantId_email: { tenantId: tenant.id, email } }, select: { id: true, name: true, email: true, status: true, emailVerifiedAt: true } }),
    );
    const eligible = customer && !customer.emailVerifiedAt && ['PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE'].includes(customer.status);
    if (eligible) await this.verification.issue(tenant.id, { ...customer, email }, req.ip ?? null); // found by this email
    return { message: GENERIC_OTP_MESSAGE, cooldownSeconds: this.config.otp.resendCooldownSeconds, expiresInSeconds: this.config.otp.ttlSeconds };
  }

  @TenantPublic()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('auth/verify-email-otp')
  @HttpCode(200)
  async verifyOtp(@CurrentTenant() tenant: ResolvedTenant, @Body() dto: VerifyOtpDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { customerId, status } = await this.verification.verify(tenant.id, dto.email, dto.otp, req.ip ?? null);
    const canSignIn = status === 'ACTIVE' || status === 'PENDING_APPROVAL';
    const session = canSignIn
      ? writeSession(res, this.config, await this.tokens.startSession({ subjectId: customerId, scope: 'customer', tenantId: tenant.id, ip: req.ip, userAgent: req.header('user-agent') }))
      : undefined;
    return { verified: true, status, ...(session ? { session } : {}) };
  }
}
