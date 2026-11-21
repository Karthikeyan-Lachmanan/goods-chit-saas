import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  DurationUnit,
  InstallmentFrequency,
  LateFeeFrequency,
  LateFeeType,
  MaturityBenefitType,
  PlanStatus,
  ScheduleType,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BONUS_TYPES, MAX_TERM_LENGTH, MAX_TERMS, type BonusType } from '../plan-engine';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Shape checks only; the plan engine performs the semantic validation. */
const AMOUNT = /^\d{1,10}(\.\d{1,2})?$/;

export class InstallmentInputDto {
  @ApiPropertyOptional({ example: '1000.00' }) @IsOptional() @Transform(trim) @Matches(AMOUNT, { message: 'amount must have up to 2 decimals' }) amount?: string | null;
  @ApiPropertyOptional({ example: '2027-01-05' }) @IsOptional() @Matches(DATE) dueDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(36500) offsetDays?: number | null;
}

export class PlanItemDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty({ example: '2' }) @Transform(({ value }) => String(value)) @Matches(/^\d{1,9}(\.\d{1,3})?$/) quantity: string;
  @ApiProperty({ example: 'box' }) @Transform(trim) @IsString() @MinLength(1) @MaxLength(30) unit: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(AMOUNT) unitValue?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() productId?: string | null;
}

export class PlanTermsDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(MAX_TERMS) @IsString({ each: true }) @MaxLength(MAX_TERM_LENGTH, { each: true }) en: string[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(MAX_TERMS) @IsString({ each: true }) @MaxLength(MAX_TERM_LENGTH, { each: true }) ta: string[];
}

export class PlanConfigDto {
  @ApiProperty({ example: '12000' }) @Transform(trim) @Matches(AMOUNT) totalValue: string;
  @ApiProperty() @IsInt() @Min(1) @Max(36500) durationValue: number;
  @ApiProperty({ enum: DurationUnit }) @IsEnum(DurationUnit) durationUnit: DurationUnit;
  @ApiProperty({ enum: InstallmentFrequency }) @IsEnum(InstallmentFrequency) installmentFrequency: InstallmentFrequency;
  @ApiProperty() @IsInt() @Min(1) @Max(520) installmentCount: number;
  @ApiProperty({ example: '1000' }) @Transform(trim) @Matches(AMOUNT) defaultInstallmentAmount: string;
  @ApiProperty({ enum: ScheduleType }) @IsEnum(ScheduleType) scheduleType: ScheduleType;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) startDate?: string | null;
  @ApiPropertyOptional({ type: [InstallmentInputDto] }) @IsOptional() @ArrayMaxSize(520) @ValidateNested({ each: true }) @Type(() => InstallmentInputDto) installments?: InstallmentInputDto[];
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) enrollmentStartDate?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(DATE) enrollmentDeadline?: string | null;
  @ApiProperty() @IsInt() @Min(0) @Max(365) gracePeriodDays: number;
  @ApiProperty({ enum: LateFeeType }) @IsEnum(LateFeeType) lateFeeType: LateFeeType;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(AMOUNT) lateFeeValue?: string | null;
  @ApiPropertyOptional({ enum: LateFeeFrequency }) @IsOptional() @IsEnum(LateFeeFrequency) lateFeeFrequency?: LateFeeFrequency | null;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(AMOUNT) lateFeeMaxAmount?: string | null;
  @ApiProperty() @IsBoolean() allowPartialPayment: boolean;
  @ApiProperty() @IsBoolean() allowAdvancePayment: boolean;
  @ApiProperty({ enum: MaturityBenefitType }) @IsEnum(MaturityBenefitType) maturityBenefitType: MaturityBenefitType;
  @ApiProperty() @Transform(trim) @IsString() @MaxLength(1000) maturityBenefitDescription: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(AMOUNT) maturityBenefitValue?: string | null;
  @ApiProperty({ type: [PlanItemDto] }) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => PlanItemDto) items: PlanItemDto[];
  @ApiPropertyOptional({ enum: BONUS_TYPES, description: 'How the final chit value is computed: extra EMIs or a percentage of the total paid' })
  @IsOptional() @IsIn(BONUS_TYPES) bonusType?: BonusType | null;
  @ApiPropertyOptional({ example: '2', description: 'Bonus EMI count or bonus percent' }) @IsOptional() @Transform(trim) @Matches(AMOUNT) bonusValue?: string | null;
  @ApiPropertyOptional({ type: () => PlanTermsDto, description: 'Numbered terms & conditions per language' })
  @IsOptional() @ValidateNested() @Type(() => PlanTermsDto) termsAndConditions?: PlanTermsDto | null;
}

export class PlanBasicsDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) planName: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) category?: string | null;
}

export class CreatePlanDto extends PlanBasicsDto {
  @ApiProperty({ type: PlanConfigDto }) @ValidateNested() @Type(() => PlanConfigDto) config: PlanConfigDto;
}

export class UpdatePlanBasicsDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MinLength(2) @MaxLength(200) planName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) category?: string | null;
}

export class UpdateVersionDto {
  @ApiProperty({ type: PlanConfigDto }) @ValidateNested() @Type(() => PlanConfigDto) config: PlanConfigDto;
}

/** New draft version: copy of the latest version unless a config is supplied. */
export class CreateVersionDto {
  @ApiPropertyOptional({ type: PlanConfigDto }) @IsOptional() @ValidateNested() @Type(() => PlanConfigDto) config?: PlanConfigDto;
}

export class PreviewScheduleDto {
  @ApiProperty({ type: PlanConfigDto }) @ValidateNested() @Type(() => PlanConfigDto) config: PlanConfigDto;
  @ApiPropertyOptional({ description: 'Enrollment date for FROM_ENROLLMENT schedules (defaults to today)' }) @IsOptional() @Matches(DATE) anchorDate?: string;
}

export class SetPlanStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED', 'ARCHIVED'] }) @IsIn(['ACTIVE', 'PAUSED', 'ARCHIVED']) status: Exclude<PlanStatus, 'DRAFT'>;
}

export class ListPlansQuery {
  @ApiPropertyOptional({ enum: PlanStatus }) @IsOptional() @IsEnum(PlanStatus) status?: PlanStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) search?: string;
}
