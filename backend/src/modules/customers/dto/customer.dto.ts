import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CustomerStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PASSWORD_MIN_LENGTH } from '../../authentication/password.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MOBILE = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;

export class CustomerProfileFields {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty({ example: '+91 98765 43210' }) @Transform(trim) @Matches(MOBILE, { message: 'mobileNumber must be a valid phone number' }) mobileNumber: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) state?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(20) postalCode?: string;
}

export class RegisterCustomerDto extends CustomerProfileFields {
  @ApiProperty() @Transform(trim) @IsEmail() @MaxLength(320) email: string;
  @ApiProperty() @IsString() @MinLength(PASSWORD_MIN_LENGTH) @MaxLength(200) password: string;
}

export class SendOtpDto {
  @ApiProperty() @Transform(trim) @IsEmail() @MaxLength(320) email: string;
}

export class VerifyOtpDto {
  @ApiProperty() @Transform(trim) @IsEmail() @MaxLength(320) email: string;
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/, { message: 'otp must be 6 digits' }) otp: string;
}

/** Staff-created customer (no password). Mobile is required; email is optional. */
export class CreateCustomerDto extends CustomerProfileFields {
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value)) @IsEmail() @MaxLength(320) email?: string;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsEmail() @MaxLength(320) email?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(MOBILE) mobileNumber?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) state?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(20) postalCode?: string;
}

/** Fields a customer may change on their own profile (email is not one of them). */
export class UpdateOwnProfileDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(MOBILE) mobileNumber?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) state?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(20) postalCode?: string;
}

export class SetCustomerStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) @IsIn(['ACTIVE', 'SUSPENDED']) status: 'ACTIVE' | 'SUSPENDED';
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class RejectCustomerDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class ListCustomersQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ enum: CustomerStatus }) @IsOptional() @IsEnum(CustomerStatus) status?: CustomerStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) search?: string;
  /** Registration date filters (business time zone). */
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) month?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}
