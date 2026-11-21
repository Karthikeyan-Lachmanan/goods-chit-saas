import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuthGuard } from './common/guards/auth.guard';
import { TenantResolutionMiddleware } from './common/middleware/tenant-resolution.middleware';
import { AppConfigModule } from './config/config.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { CustomerVerificationModule } from './modules/customer-verification/customer-verification.module';
import { CustomersModule } from './modules/customers/customers.module';
import { GoodsPlansModule } from './modules/goods-plans/goods-plans.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { MembersModule } from './modules/members/members.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { AuthenticationModule } from './modules/authentication/authentication.module';
import { AuthorizationModule } from './modules/authorization/authorization.module';
import { DomainsModule } from './modules/domains/domains.module';
import { HealthController } from './modules/health/health.controller';
import { PlatformModule } from './modules/platform/platform.module';
import { TenantSettingsModule } from './modules/tenant-settings/tenant-settings.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
        transport: process.env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
        // Never log credentials, tokens or cookies.
        redact: {
          paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', '*.password', '*.otp', '*.refreshToken'],
          censor: '[redacted]',
        },
        customProps: (req) => ({ tenantId: (req as { tenant?: { id: string } }).tenant?.id }),
      },
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 300 }],
      // Integration tests log in many times from one IP. Never set this in production.
      skipIf: () => process.env.NODE_ENV === 'test' && process.env.DISABLE_RATE_LIMIT === 'true',
    }),
    AppConfigModule,
    DatabaseModule,
    AuditLogsModule,
    AuthorizationModule,
    AuthenticationModule,
    EmailModule,
    DomainsModule,
    TenantSettingsModule,
    PlatformModule,
    CustomerVerificationModule,
    CustomersModule,
    GoodsPlansModule,
    SubscriptionsModule,
    PaymentsModule,
    MembersModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: rate limiting runs before authentication.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(TenantResolutionMiddleware).forRoutes('*path');
  }
}
