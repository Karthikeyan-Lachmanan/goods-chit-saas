import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PASSWORD_MIN_LENGTH } from '../password.service';
import type { AccountType } from '../auth.service';

const ACCOUNT_TYPES = ['staff', 'customer'] as const;

export class LoginDto {
  @ApiProperty({ example: 'admin@business-a.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;

  @ApiPropertyOptional({ enum: ACCOUNT_TYPES, default: 'staff' })
  @IsOptional()
  @IsIn(ACCOUNT_TYPES)
  accountType?: AccountType;
}

export class ForgotPasswordDto {
  @ApiProperty() @IsEmail() @MaxLength(320) email: string;
  @ApiPropertyOptional({ enum: ACCOUNT_TYPES, default: 'staff' }) @IsOptional() @IsIn(ACCOUNT_TYPES) accountType?: AccountType;
}

export class ResetPasswordDto {
  @ApiProperty() @IsString() @MinLength(20) @MaxLength(200) token: string;
  @ApiProperty() @IsString() @MinLength(PASSWORD_MIN_LENGTH) @MaxLength(200) password: string;
  @ApiPropertyOptional({ enum: ACCOUNT_TYPES, default: 'staff' }) @IsOptional() @IsIn(ACCOUNT_TYPES) accountType?: AccountType;
}
