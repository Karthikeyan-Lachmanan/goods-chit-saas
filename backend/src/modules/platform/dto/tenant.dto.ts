import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TenantStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SLUG_RE } from '../../../common/utils/hostname';
import { PASSWORD_MIN_LENGTH } from '../../authentication/password.service';

export class TenantAdminDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty() @IsEmail() @MaxLength(320) email: string;
  /** Required only if no platform account exists for this email. */
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(PASSWORD_MIN_LENGTH) @MaxLength(200) password?: string;
}

export class CreateTenantDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) tenantName: string;
  @ApiProperty({ example: 'tenant-a', description: 'Lower-case; becomes <slug>.<platform root domain>' })
  @Matches(SLUG_RE, { message: 'tenantSlug must be 3-63 lower-case letters, digits or inner hyphens' })
  tenantSlug: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(320) contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) contactPhone?: string;
  @ApiProperty({ type: TenantAdminDto }) @ValidateNested() @Type(() => TenantAdminDto) admin: TenantAdminDto;
}

export class UpdateTenantDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(200) tenantName?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(320) contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) contactPhone?: string;
}

export class UpdateTenantStatusDto {
  @ApiProperty({ enum: TenantStatus }) @IsEnum(TenantStatus) status: TenantStatus;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class ListTenantsQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ enum: TenantStatus }) @IsOptional() @IsEnum(TenantStatus) status?: TenantStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) search?: string;
}
