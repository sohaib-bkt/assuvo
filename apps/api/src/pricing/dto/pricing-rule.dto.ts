import { IsInt, IsOptional, IsString, Min, Max, MinLength } from 'class-validator';

export class UpsertPricingRuleDto {
  @IsString()
  @MinLength(1)
  insuranceType: string;

  @IsInt()
  @Min(0)
  @Max(10000000)
  priceCents: number;
}

export class UpdatePricingRuleStatusDto {
  @IsOptional()
  isActive?: boolean;
}