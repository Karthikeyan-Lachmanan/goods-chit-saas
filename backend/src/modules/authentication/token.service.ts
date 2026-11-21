import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AuthScope } from '../../common/types/request-context';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../database/prisma.service';

export interface AccessTokenPayload {
  /** platform_users.id for staff/platform scopes, customers.id for the customer scope. */
  sub: string;
  sid: string;
  scope: AuthScope;
  /** Tenant the token is bound to (tenant and customer scopes). */
  tid?: string;
}

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  sessionId: string;
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

interface IssueArgs {
  /** Staff / super admin id, or customer id when scope = 'customer'. */
  subjectId: string;
  scope: AuthScope;
  tenantId?: string;
  ip?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  signAccessToken(payload: AccessTokenPayload): string {
    return this.jwt.sign(payload, {
      secret: this.config.jwt.accessSecret,
      expiresIn: this.config.jwt.accessTtlSeconds,
      issuer: this.config.jwt.issuer,
      audience: this.config.jwt.audience,
      algorithm: 'HS256',
    });
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    return this.jwt.verify<AccessTokenPayload>(token, {
      secret: this.config.jwt.accessSecret,
      issuer: this.config.jwt.issuer,
      audience: this.config.jwt.audience,
      algorithms: ['HS256'],
    });
  }

  /** Creates a new session (new token family) and returns access + refresh tokens. */
  startSession(args: IssueArgs): Promise<IssuedTokens> {
    return this.issue({ ...args, familyId: randomUUID() });
  }

  async issue(args: IssueArgs & { familyId: string; db?: Pick<PrismaService, 'authSession'> }): Promise<IssuedTokens> {
    if (args.scope !== 'platform' && !args.tenantId) throw new Error(`${args.scope} sessions must be tenant-bound`);
    const refreshToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.refreshTokenTtlDays * 86_400_000);
    const session = await (args.db ?? this.prisma).authSession.create({
      data: {
        userId: args.scope === 'customer' ? null : args.subjectId,
        customerId: args.scope === 'customer' ? args.subjectId : null,
        boundTenantId: args.scope === 'platform' ? null : args.tenantId!,
        familyId: args.familyId,
        refreshTokenHash: hashRefreshToken(refreshToken),
        expiresAt,
        ipAddress: args.ip?.slice(0, 64) ?? null,
        userAgent: args.userAgent?.slice(0, 500) ?? null,
      },
      select: { id: true },
    });
    const accessToken = this.signAccessToken({
      sub: args.subjectId,
      sid: session.id,
      scope: args.scope,
      ...(args.scope === 'platform' ? {} : { tid: args.tenantId }),
    });
    return {
      accessToken,
      accessTokenExpiresIn: this.config.jwt.accessTtlSeconds,
      refreshToken,
      refreshTokenExpiresAt: expiresAt,
      sessionId: session.id,
    };
  }
}
