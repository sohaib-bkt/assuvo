import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from 'class-validator';

export class CreateOrganizationDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsEmail()
  brokerEmail?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  brokerPassword?: string;

  @IsOptional()
  @IsString()
  twilioNumber?: string;

  @IsOptional()
  @IsString()
  vapiAssistantId?: string;

  @IsOptional()
  @IsString()
  vapiApiKey?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000000)
  autoPriceCents?: number;

  @IsOptional()
  @IsString()
  stripeSecretKey?: string;

  @IsOptional()
  @IsString()
  stripeWebhookSecret?: string;

  @IsOptional()
  @IsString()
  resendApiKey?: string;

  @IsOptional()
  @IsString()
  resendFrom?: string;

  @IsOptional()
  @IsString()
  twilioSmsFrom?: string;
}

export class UpdateOrganizationActiveDto {
  @IsBoolean()
  isActive: boolean;
}

export class UpdateOrganizationVoiceDto {
  @IsOptional()
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'twilioNumber must be E.164 (e.g. +33612345678)' })
  twilioNumber?: string;

  @IsOptional()
  @IsString()
  vapiAssistantId?: string;
}

export class UpdateOrganizationStripeDto {
  @IsOptional()
  @IsString()
  stripeSecretKey?: string;

  @IsOptional()
  @IsString()
  stripeWebhookSecret?: string;
}

export class UpdateOrganizationConfigDto {
  @IsOptional()
  @IsString()
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'twilioNumber must be E.164 (e.g. +33612345678)' })
  twilioNumber?: string;

  @IsOptional()
  @IsString()
  vapiAssistantId?: string;

  @IsOptional()
  @IsString()
  vapiApiKey?: string;

  @IsOptional()
  @IsString()
  stripeSecretKey?: string;

  @IsOptional()
  @IsString()
  stripeWebhookSecret?: string;

  @IsOptional()
  @IsString()
  resendApiKey?: string;

  @IsOptional()
  @IsString()
  resendFrom?: string;

  @IsOptional()
  @IsString()
  twilioSmsFrom?: string;
}