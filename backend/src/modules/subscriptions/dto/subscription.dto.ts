import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubscriptionStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { Equals, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KEY = /^[A-Za-z0-9_-]{8,100}$/;

/** Staff enrolling a customer (approved immediately). */
export class CreateSubscriptionDto {
  @ApiProperty() @IsUUID() customerId: string;
  @ApiProperty() @IsUUID() planId: string;
  @ApiPropertyOptional({ description: 'Enrollment date for plans scheduled from enrollment (defaults to today)' }) @IsOptional() @Matches(DATE) startDate?: string;
  @ApiPropertyOptional({ description: 'Retry-safe key: the same key never creates a second subscription' }) @IsOptional() @Matches(KEY) idempotencyKey?: string;
}

/** Customer applying from the portal / join page. */
export class ApplySubscriptionDto {
  @ApiProperty() @IsUUID() planId: string;
  @ApiProperty({ description: 'The customer accepted the displayed terms' }) @IsBoolean() @Equals(true, { message: 'You must accept the plan terms' }) acceptTerms: boolean;
  @ApiPropertyOptional() @IsOptional() @Matches(KEY) idempotencyKey?: string;
}

export class SubscriptionReasonDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class DeliverSubscriptionDto {
  @ApiPropertyOptional({ description: 'e.g. who collected the goods, or courier reference' }) @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

export class ListSubscriptionsQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ enum: SubscriptionStatus }) @IsOptional() @IsEnum(SubscriptionStatus) status?: SubscriptionStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() planId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional({ description: 'Subscription no., customer name / no., phone or email' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ enum: ['APPLICATION', 'START'], default: 'APPLICATION' }) @IsOptional() @IsIn(['APPLICATION', 'START']) dateField?: 'APPLICATION' | 'START';
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) to?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) month?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}
