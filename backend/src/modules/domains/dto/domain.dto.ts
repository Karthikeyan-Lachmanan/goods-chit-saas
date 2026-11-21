import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SslStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class AddDomainDto {
  @ApiProperty({ example: 'chit.business-a.com' })
  @IsString()
  @MaxLength(253)
  domain: string;
}

export class UpdateDomainDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
}

export class UpdateSslStatusDto {
  @ApiProperty({ enum: SslStatus }) @IsEnum(SslStatus) sslStatus: SslStatus;
}
