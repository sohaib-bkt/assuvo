import { ApplicationStatus } from '../../generated/prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateApplicationStatusDto {
  @IsEnum(ApplicationStatus)
  status!: ApplicationStatus;
}
