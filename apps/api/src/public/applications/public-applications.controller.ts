import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { IsEmail, IsObject, IsOptional, IsString } from 'class-validator';
import { ApplicationsService } from '../../applications/applications.service';

export class UpdateDossierDto {
  @IsOptional()
  @IsString()
  firstName?: string;

  @IsOptional()
  @IsString()
  lastName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsObject()
  formData?: Record<string, unknown>;
}

interface DossierUploadFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('public-applications')
@Controller('public/applications')
export class PublicApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  /**
   * Public dossier read — scoped entirely by the unguessable secure-link token.
   */
  @Get(':token')
  getDossier(@Param('token') token: string) {
    return this.applicationsService.getDossierByToken(token);
  }

  @Patch(':token')
  updateDossier(@Param('token') token: string, @Body() dto: UpdateDossierDto) {
    return this.applicationsService.updateDossierByToken(token, dto);
  }

  @Post(':token/documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async uploadDocument(
    @Param('token') token: string,
    @UploadedFile() file: DossierUploadFile | undefined,
    @Body('requirementName') requirementName?: string,
  ): Promise<{ documentId: string }> {
    return this.applicationsService.addDocumentByToken(token, file as DossierUploadFile, requirementName);
  }
}
