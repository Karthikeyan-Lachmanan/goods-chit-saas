import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMode, PaymentStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? (value.trim() === '' ? undefined : value.trim()) : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[A-Za-z0-9_-]{8,100}$/;

/**
 * Records the payment of one or more installments (EMIs), oldest first; one payment
 * row per EMI, each for that EMI's balance. Only EMIs due by the end of next month.
 */
export class RecordPaymentDto {
  @ApiProperty() @IsUUID() subscriptionId: string;
  @ApiPropertyOptional({ description: 'Single EMI (same as installmentIds: [id])' }) @ValidateIf((o: RecordPaymentDto) => !o.installmentIds) @IsUUID() installmentId?: string;
  @ApiPropertyOptional({ description: 'EMIs to settle: the oldest unpaid ones, in order', type: [String] })
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(24) @IsUUID('all', { each: true }) installmentIds?: string[];
  @ApiProperty({ enum: PaymentMode }) @IsEnum(PaymentMode) mode: PaymentMode;
  @ApiProperty({ example: '2026-12-05', description: 'Date the money was received (not in the future)' }) @Matches(DATE) paidOn: string;
  @ApiPropertyOptional({ description: 'UPI / bank transaction id, cheque number...' }) @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) reference?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(500) notes?: string;
  @ApiPropertyOptional({ description: 'Retry-safe key: the same key never records twice' }) @IsOptional() @Matches(KEY) idempotencyKey?: string;
}

export class PaymentReasonDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class ListPaymentsQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ enum: PaymentStatus }) @IsOptional() @IsEnum(PaymentStatus) status?: PaymentStatus;
  @ApiPropertyOptional({ enum: PaymentMode }) @IsOptional() @IsEnum(PaymentMode) mode?: PaymentMode;
  @ApiPropertyOptional() @IsOptional() @IsUUID() planId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() subscriptionId?: string;
  @ApiPropertyOptional({ description: 'Receipt no., member ID, name or phone' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ description: 'Paid on or after' }) @IsOptional() @Matches(DATE) from?: string;
  @ApiPropertyOptional({ description: 'Paid on or before' }) @IsOptional() @Matches(DATE) to?: string;
}

export class CollectableQuery {
  @ApiPropertyOptional({ description: 'Member ID, name, phone or subscription no.' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ description: 'Just this subscription (payment popup opened from a member)' }) @IsOptional() @IsUUID() subscriptionId?: string;
}
