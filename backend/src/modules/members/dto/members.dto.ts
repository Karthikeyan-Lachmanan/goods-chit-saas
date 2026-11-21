import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export const MEMBER_VIEWS = ['MEMBERS', 'PENDING', 'VERIFY', 'DUE', 'DELIVER', 'NO_PLAN', 'SUSPENDED', 'ALL'] as const;
export type MemberView = (typeof MEMBER_VIEWS)[number];

const PERIOD = /^(current|all|\d{4})$/;

export class MembersPeriodQuery {
  @ApiPropertyOptional({ description: "'current' (default): plans running now; a year: plans ending that year; 'all'" })
  @IsOptional() @Matches(PERIOD) period?: string;
}

export class ListMembersQuery extends MembersPeriodQuery {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @ApiPropertyOptional({ enum: MEMBER_VIEWS }) @IsOptional() @IsIn(MEMBER_VIEWS) view?: MemberView;
  @ApiPropertyOptional() @IsOptional() @IsUUID() planId?: string;
  @ApiPropertyOptional({ description: 'Name, member ID, phone, email or subscription no.' }) @IsOptional() @IsString() @MaxLength(100) search?: string;
}
