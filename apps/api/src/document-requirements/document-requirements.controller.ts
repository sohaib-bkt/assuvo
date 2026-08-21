import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { DocumentRequirementsService } from './document-requirements.service';
import {
  CreateDocumentRequirementDto,
  UpdateDocumentRequirementDto,
} from './dto/document-requirement.dto';

@ApiTags('document-requirements')
@Controller('document-requirements')
@UseGuards(JwtAuthGuard)
export class DocumentRequirementsController {
  constructor(private readonly service: DocumentRequirementsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query('insuranceType') insuranceType?: string) {
    return this.service.list(user.organizationId, insuranceType);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDocumentRequirementDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateDocumentRequirementDto,
  ) {
    return this.service.update(user.organizationId, id, dto);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.service.remove(user.organizationId, id);
  }
}
