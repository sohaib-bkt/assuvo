import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDocumentRequirementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  insuranceType: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  description?: string;
}

export class UpdateDocumentRequirementDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
