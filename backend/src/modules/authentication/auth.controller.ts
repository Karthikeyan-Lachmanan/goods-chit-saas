import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Authenticated, CurrentAuth, Public } from '../../common/decorators/access.decorators';
import type { AuthContext } from '../../common/types/request-context';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { AuthService } from './auth.service';
import { ForgotPasswordDto, LoginDto, ResetPasswordDto } from './dto/login.dto';
import { PasswordResetService } from './password-reset.service';
import { clearSession, CSRF_HEADER, readRefreshCookie, writeSession } from './session-cookie';
import { TokenService } from './token.service';

export { CSRF_HEADER, REFRESH_COOKIE } from './session-cookie';

/*
 * Customer registration and email OTP endpoints (/auth/register,
 * /auth/send-email-otp, /auth/verify-email-otp) live in CustomerAuthController.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly resets: PasswordResetService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Staff (default) or customer sign-in; the tenant comes from the host. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const issued = await this.auth.login(dto.email, dto.password, dto.accountType ?? 'staff', {
      tenant: req.tenant,
      hostKind: req.hostKind,
      ip: req.ip,
      userAgent: req.header('user-agent'),
    });
    return writeSession(res, this.config, issued);
  }

  /** Cookie-authenticated, so it requires the CSRF header (custom headers cannot be sent cross-site without CORS approval). */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertCsrfHeader(req);
    try {
      const issued = await this.auth.refresh(readRefreshCookie(req) ?? '', { tenant: req.tenant, ip: req.ip, userAgent: req.header('user-agent') });
      return writeSession(res, this.config, issued);
    } catch (e) {
      clearSession(res, this.config);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    this.assertCsrfHeader(req);
    let sid: string | undefined;
    const bearer = req.header('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (bearer) {
      try {
        sid = this.tokens.verifyAccessToken(bearer).sid;
      } catch {
        /* expired access token: the refresh cookie still identifies the session */
      }
    }
    await this.auth.logout(readRefreshCookie(req), sid);
    clearSession(res, this.config);
  }

  /** Always answers the same way, whether or not the account exists. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    // A tenant domain was verified against tenant_domains, so it is safe to link back to it.
    const origin = req.tenant?.source === 'domain' ? `${req.protocol}://${req.host}` : this.config.appBaseUrl;
    await this.resets.request(dto.email, dto.accountType ?? 'staff', { tenant: req.tenant, hostKind: req.hostKind, origin, ip: req.ip ?? null });
    return { message: 'If an account exists for this email, a reset link is on its way.' };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    await this.resets.reset(dto.token, dto.password, dto.accountType ?? 'staff', { tenant: req.tenant, ip: req.ip ?? null });
    return { message: 'Your password has been changed. Please sign in.' };
  }

  @Authenticated()
  @ApiBearerAuth()
  @Get('me')
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth);
  }

  private assertCsrfHeader(req: Request) {
    if (req.header(CSRF_HEADER) !== '1') throw new ForbiddenException('Missing CSRF protection header');
  }
}
