import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsEmail, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { CustomerProfileFields } from '../../customers/dto/customer.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value);
const MOBILE = /^\+?[0-9][0-9 -]{6,18}[0-9]$/;

/** Quick self sign-up: customer details + the chosen plan. No password, no account. */
export class QuickJoinDto extends CustomerProfileFields {
  @ApiPropertyOptional({ description: 'Optional; unique per business when given' })
  @IsOptional() @Transform(emptyToUndefined) @IsEmail() @MaxLength(320) email?: string;
  @ApiProperty() @IsUUID() planId: string;
  @ApiProperty({ description: 'Must be true: the customer accepted the displayed terms' }) @IsBoolean() @Equals(true, { message: 'Please accept the plan terms' }) acceptTerms: boolean;
  @ApiPropertyOptional({ description: 'Client-generated; a retried request returns the same result' }) @IsOptional() @IsString() @MaxLength(100) idempotencyKey?: string;
}

/** Member ID + the mobile number used at sign-up. Both must match. */
export class MemberLookupDto {
  @ApiProperty({ example: 'CUS-000123' }) @Transform(trim) @IsString() @Matches(/^[A-Za-z]{2,6}[- ]?\d{1,10}$/, { message: 'Enter your member ID, like CUS-000123' }) memberId: string;
  @ApiProperty({ example: '98765 43210' }) @Transform(trim) @Matches(MOBILE, { message: 'Enter the mobile number you signed up with' }) mobileNumber: string;
}
