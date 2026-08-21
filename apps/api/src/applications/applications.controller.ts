import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { ApplicationsService } from './applications.service';
import { UpdateApplicationStatusDto } from './dto/update-application-status.dto';
import { ReviewDocumentDto } from './dto/review-document.dto';
import { ApplicationStatus } from '../generated/prisma/client';

interface ContractUploadFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@ApiTags('applications')
@Controller('applications')
@UseGuards(JwtAuthGuard)
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('status') status?: ApplicationStatus,
  ) {
    return this.applicationsService.listForOrganization(user.organizationId, status);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.applicationsService.getDetailForOrganization(user.organizationId, id);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationStatusDto,
  ) {
    return this.applicationsService.updateStatus(user.organizationId, id, dto.status, user.id);
  }

  @Post(':id/documents/:documentId/review')
  reviewDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('documentId') documentId: string,
    @Body() dto: ReviewDocumentDto,
  ) {
    return this.applicationsService.reviewDocument(
      user.organizationId,
      id,
      documentId,
      dto.decision,
      user.id,
    );
  }

  @Post(':id/payment-link')
  createPaymentLink(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.applicationsService.createPaymentLink(user.organizationId, id, user.id);
  }

  @Post(':id/contract')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  uploadAndSendContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file: ContractUploadFile | undefined,
  ) {
    return this.applicationsService.uploadAndSendContract(
      user.organizationId,
      id,
      file as ContractUploadFile,
      user.id,
    );
  }

  @Get(':id/audit')
  audit(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.applicationsService.listAuditForOrganization(user.organizationId, id);
  }
}
