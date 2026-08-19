import { IsEmail, IsEnum, IsObject, IsOptional, IsPhoneNumber, IsString, MaxLength } from 'class-validator';
import { LeadSource } from '../../generated/prisma/client';

export class WebhookLeadDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @IsPhoneNumber()
  phone: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  insuranceType?: string;

  @IsOptional()
  @IsEnum(LeadSource)
  source?: LeadSource;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}