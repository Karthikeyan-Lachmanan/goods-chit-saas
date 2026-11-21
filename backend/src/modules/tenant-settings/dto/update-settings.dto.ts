import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'ianaTimezone' })
export class IsIanaTimezone implements ValidatorConstraintInterface {
  validate(v: unknown): boolean {
    if (typeof v !== 'string') return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: v });
      return true;
    } catch {
      return false;
    }
  }
  defaultMessage(): string {
    return 'timezone must be a valid IANA time zone';
  }
}

export class BrandingDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) displayName?: string;
  @ApiPropertyOptional({ example: '#1d4ed8' }) @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(320) supportEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) supportPhone?: string;
  /** Language customers see first on public pages (they can switch). */
  @ApiPropertyOptional({ enum: ['en', 'ta'] }) @IsOptional() @IsIn(['en', 'ta']) defaultLocale?: 'en' | 'ta';
}

export class UpdateTenantSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requireEmailVerification?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requireCustomerApproval?: boolean;
  @ApiPropertyOptional({ description: 'Plan applications from active customers become active without staff approval' }) @IsOptional() @IsBoolean() autoApproveApplications?: boolean;
  @ApiPropertyOptional({ description: 'Recorded payments count only after a second staff member verifies them' }) @IsOptional() @IsBoolean() requirePaymentVerification?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowCustomerRegistration?: boolean;
  @ApiPropertyOptional({ example: 'Asia/Kolkata' }) @IsOptional() @Validate(IsIanaTimezone) timezone?: string;
  @ApiPropertyOptional({ example: 'INR' }) @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @ApiPropertyOptional({ type: BrandingDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BrandingDto)
  branding?: BrandingDto;
}
