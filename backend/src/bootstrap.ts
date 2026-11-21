import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { Logger } from 'nestjs-pino';
import { CENTRAL_TENANT_HEADER } from './common/middleware/tenant-resolution.middleware';
import { APP_CONFIG, AppConfig } from './config/configuration';
import { CSRF_HEADER } from './modules/authentication/auth.controller';

/** Applies the HTTP pipeline. Shared by main.ts and the integration tests. */
export function configureApp(app: NestExpressApplication): INestApplication {
  const config = app.get<AppConfig>(APP_CONFIG);

  app.useLogger(app.get(Logger));
  // Only trust X-Forwarded-* from our own reverse proxy hops; otherwise the
  // Host header seen by the socket is used for tenant resolution.
  app.set('trust proxy', config.trustProxyHops > 0 ? config.trustProxyHops : false);
  app.disable('x-powered-by');
  app.use(cookieParser());
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, stopAtFirstError: false }),
  );
  app.enableCors({
    // Tenant custom domains are dynamic; in production the frontend is served
    // from the same origin via the reverse proxy, so CORS is only for dev tooling.
    origin: config.corsOrigins.length ? config.corsOrigins : false,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', CSRF_HEADER, CENTRAL_TENANT_HEADER],
  });

  if (config.nodeEnv !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('GoodsChit API')
      .setDescription('Multi-tenant goods-based chit management SaaS')
      .setVersion('1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  }
  app.enableShutdownHooks();
  return app;
}
