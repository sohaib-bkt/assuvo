import { plainToInstance } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Min, validateSync } from 'class-validator';

enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @Min(1)
  PORT: number = 3001;

  @IsString()
  DATABASE_URL: string;

  @IsString()
  REDIS_URL: string;

  @IsString()
  JWT_ACCESS_SECRET: string;

  @IsString()
  JWT_ACCESS_EXPIRES_IN: string = '15m';

  @IsString()
  JWT_REFRESH_SECRET: string;

  @IsString()
  JWT_REFRESH_EXPIRES_IN: string = '7d';

  @IsString()
  WEB_URL: string = 'http://localhost:3000';

  @IsOptional()
  @IsString()
  API_BASE_URL?: string;

  // Vapi credentials are per-organization (Organization.vapiApiKey);
  // no platform fallback — VAPI_API_KEY / VAPI_ASSISTANT_ID removed.
  @IsOptional()
  @IsString()
  VAPI_WEBHOOK_SECRET?: string;

  @IsOptional()
  @IsString()
  DEFAULT_TWILIO_NUMBER?: string;

  @IsOptional()
  @IsNumber()
  SECURE_LINK_TTL_DAYS: number = 7;

  @IsOptional()
  @IsString()
  UPLOAD_DIR?: string;

  @IsOptional()
  @IsString()
  TWILIO_ACCOUNT_SID?: string;

  @IsOptional()
  @IsString()
  TWILIO_AUTH_TOKEN?: string;

  @IsOptional()
  @IsString()
  TWILIO_SMS_FROM?: string;

  @IsOptional()
  @IsString()
  RESEND_API_KEY?: string;

  @IsOptional()
  @IsString()
  RESEND_FROM?: string;

  @IsOptional()
  @IsString()
  STRIPE_SECRET_KEY?: string;

  @IsOptional()
  @IsString()
  STRIPE_WEBHOOK_SECRET?: string;

  /** Sprint 6 — real OCR when set; heuristic analysis otherwise. */
  @IsOptional()
  @IsString()
  MISTRAL_API_KEY?: string;

  /** Sprint 10 — Pinecone vector DB for RAG knowledge base. */
  @IsOptional()
  @IsString()
  PINECONE_API_KEY?: string;

  @IsOptional()
  @IsString()
  PINECONE_INDEX?: string;

  @IsOptional()
  @IsString()
  PINECONE_HOST?: string;
}

export function validateEnv(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validated, { skipMissingProperties: false });
  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.toString()}`);
  }
  return validated;
}