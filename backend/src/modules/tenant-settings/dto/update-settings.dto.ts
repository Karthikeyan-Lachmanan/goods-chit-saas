import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

export class SupportPhoneDto {
  /** Who or what the number is for, e.g. "Collections" or "Ravi". */
  @ApiPropertyOptional({ example: 'Collections' }) @IsOptional() @IsString() @MaxLength(40) label?: string;
  @ApiProperty({ example: '+91 98765 43210' }) @Matches(/^\+?[0-9][0-9 ()-]{4,18}[0-9]$/, { message: 'number must be a valid phone number' }) number!: string;
}

export class BrandingDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) displayName?: string;
  @ApiPropertyOptional({ example: '#1d4ed8' }) @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(320) supportEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) supportPhone?: string;
  /** Replaces the whole list. Shown on the customer sign-up and "my chit" pages. */
  @ApiPropertyOptional({ type: [SupportPhoneDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => SupportPhoneDto)
  supportPhones?: SupportPhoneDto[];
  /** UPI ID and/or number customers pay to, free text (e.g. "vstar@okaxis / 98765 43210"). Empty string clears it. */
  @ApiPropertyOptional({ example: 'vstarcrackers@okaxis' }) @IsOptional() @IsString() @MaxLength(200) paymentUpi?: string | null;
  /** Language customers see first on public pages (they can switch). */
  @ApiPropertyOptional({ enum: ['en', 'ta'] }) @IsOptional() @IsIn(['en', 'ta']) defaultLocale?: 'en' | 'ta';
}

export class UploadLogoDto {
  /** Base64 image bytes (a data: URL prefix is accepted). PNG, JPEG or WebP, at most 64 KB decoded. */
  @ApiProperty() @IsString() @MaxLength(90_000) data!: string;
}

export class UploadPaymentQrDto {
  /** Base64 image bytes (a data: URL prefix is accepted). PNG, JPEG or WebP, at most 72 KB decoded. */
  @ApiProperty() @IsString() @MaxLength(99_000) data!: string;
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
