import { Global, Module } from '@nestjs/common';
import path from 'node:path';
import { APP_CONFIG, AppConfig } from '../config/configuration';
import { EmailService } from './email.service';
import { EMAIL_PROVIDER, EmailProvider, MemoryEmailProvider, OutboxEmailProvider, SmtpEmailProvider } from './providers';

@Global()
@Module({
  providers: [
    {
      provide: EMAIL_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): EmailProvider => {
        switch (config.email.provider) {
          case 'smtp':
            return new SmtpEmailProvider(config.email.smtpUrl!);
          case 'memory':
            return new MemoryEmailProvider();
          case 'outbox':
            return new OutboxEmailProvider(path.resolve(config.email.outboxDir));
        }
      },
    },
    EmailService,
  ],
  exports: [EmailService, EMAIL_PROVIDER],
})
export class EmailModule {}
