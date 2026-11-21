import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { MembershipStatus } from '@prisma/client';
import { PASSWORD_MIN_LENGTH } from '../../authentication/password.service';

export class CreateRoleDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) roleName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) permissions: string[];
}

export class SetRolePermissionsDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) permissions: string[];
}

export class CreateStaffDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty() @IsEmail() @MaxLength(320) email: string;
  /** Used only when no platform account exists for the email yet. */
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(PASSWORD_MIN_LENGTH) @MaxLength(200) password?: string;
  @ApiProperty() @IsUUID() roleId: string;
}

export class UpdateStaffDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() roleId?: string;
  @ApiPropertyOptional({ enum: MembershipStatus }) @IsOptional() @IsEnum(MembershipStatus) status?: MembershipStatus;
}
