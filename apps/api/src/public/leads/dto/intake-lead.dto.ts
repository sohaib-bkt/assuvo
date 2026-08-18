import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export enum RequestType {
  ATTESTATION_IMMEDIATE = 'ATTESTATION_IMMEDIATE',
  QUOTE = 'QUOTE',
  COMPARISON = 'COMPARISON',
}

export enum DriverType {
  PRINCIPAL = 'PRINCIPAL',
  SECONDARY = 'SECONDARY',
  YOUNG_DRIVER = 'YOUNG_DRIVER',
  OTHER = 'OTHER',
}

export enum Gender {
  HOMME = 'HOMME',
  FEMME = 'FEMME',
}

export enum InjuryType {
  CORPOREL = 'CORPOREL',
  MATERIEL = 'MATERIEL',
}

const CURRENT_YEAR = new Date().getFullYear();

// 1. Véhicule
export class VehicleDto {
  @IsString()
  @Matches(/^[A-Z]{2}-\d{3}-[A-Z]{2}$/i, {
    message: 'licensePlate must match format AA-123-BB',
  })
  licensePlate: string;
}

// 2. Demande
export class RequestDto {
  @IsEnum(DriverType)
  driverType: DriverType;

  @IsEnum(RequestType)
  requestType: RequestType;
}

// 3. Profil
export class ProfileDto {
  @IsEnum(Gender)
  gender: Gender;

  @IsString()
  @Matches(/^\d{2}\/\d{2}\/\d{4}$/, {
    message: 'birthDate must match format JJ/MM/AAAA',
  })
  birthDate: string;

  @IsString()
  @Matches(/^\d{4,5}$/, { message: 'postalCode must be 4 or 5 digits' })
  postalCode: string;

  @IsOptional()
  @IsString()
  city?: string;
}

// 4. Historique — one claim entry
export class ClaimDto {
  @IsDateString({}, { message: 'claim date must be a valid ISO date' })
  date: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  type: string;

  @IsIn([0, 50, 100], { message: 'responsibility must be 0, 50 or 100 (percent)' })
  responsibility: 0 | 50 | 100;

  @IsEnum(InjuryType)
  injuries: InjuryType;
}

export class HistoryDto {
  @IsInt()
  @Min(1)
  @Max(12)
  licenseMonth: number;

  @IsInt()
  @Min(1950)
  @Max(CURRENT_YEAR)
  licenseYear: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ClaimDto)
  claims: ClaimDto[];
}

// 5. Bonus / Malus
export class BonusMalusDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.5, { message: 'bonus-malus coefficient must be >= 0.50' })
  @Max(3.5)
  coefficient: number;
}

// 6. Assurance actuelle
export class CurrentInsuranceDto {
  @IsBoolean()
  insured: boolean;

  @ValidateIf((o) => o.insured)
  @IsString()
  @MinLength(2)
  insurer?: string;
}

// 7. Contact + consentement
export class LeadContactDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  firstName: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  lastName: string;

  @IsEmail()
  email: string;

  @IsString()
  @Matches(/^\+?[0-9\s\-().]{7,20}$/, { message: 'phone must be a valid number' })
  phone: string;

  @IsBoolean()
  @IsNotEmpty({ message: 'terms must be explicitly accepted (true)' })
  @IsIn([true], { message: 'terms (CGU/RGPD) must be accepted' })
  termsAccepted: boolean;
}

export class IntakeLeadDto {
  @IsOptional()
  @IsString()
  externalId?: string;

  @IsOptional()
  @IsString()
  @IsIn(['AUTO'], { message: 'insuranceType must be "AUTO"' })
  insuranceType = 'AUTO';

  @IsObject()
  @ValidateNested()
  @Type(() => VehicleDto)
  vehicle: VehicleDto;

  @IsObject()
  @ValidateNested()
  @Type(() => RequestDto)
  request: RequestDto;

  @IsObject()
  @ValidateNested()
  @Type(() => ProfileDto)
  profile: ProfileDto;

  @IsObject()
  @ValidateNested()
  @Type(() => HistoryDto)
  history: HistoryDto;

  @IsObject()
  @ValidateNested()
  @Type(() => BonusMalusDto)
  bonusMalus: BonusMalusDto;

  @IsObject()
  @ValidateNested()
  @Type(() => CurrentInsuranceDto)
  currentInsurance: CurrentInsuranceDto;

  @IsObject()
  @ValidateNested()
  @Type(() => LeadContactDto)
  contact: LeadContactDto;
}