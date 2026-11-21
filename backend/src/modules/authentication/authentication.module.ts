import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthorizationModule } from '../authorization/authorization.module';
import { TenantSettingsModule } from '../tenant-settings/tenant-settings.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Global()
@Module({
  imports: [JwtModule.register({}), AuthorizationModule, TenantSettingsModule],
  controllers: [AuthController],
  providers: [AuthService, TokenService, PasswordService, PasswordResetService],
  exports: [TokenService, PasswordService],
})
export class AuthenticationModule {}
