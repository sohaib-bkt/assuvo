import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  Query,
  Req,
  Body,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { KnowledgeIngestionService, IngestResult } from './knowledge-ingestion.service';
import { KnowledgeQueryService, KnowledgeChunkResult } from './knowledge-query.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentOrg } from '../common/decorators/current-org.decorator';

@ApiTags('knowledge')
@Controller('knowledge')
@UseGuards(JwtAuthGuard)
export class KnowledgeController {
  constructor(
    private readonly ingestion: KnowledgeIngestionService,
    private readonly query: KnowledgeQueryService,
  ) {}

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        sourceType: { type: 'string', enum: ['PDF', 'MD', 'CSV', 'TEXT'] },
        sourceUrl: { type: 'string' },
      },
      required: ['file', 'sourceType'],
    },
  })
  async upload(
    @CurrentOrg() orgId: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('sourceType') sourceType: string,
    @Query('sourceUrl') sourceUrl?: string,
  ): Promise<IngestResult> {
    if (!file) {
      throw new BadRequestException('FILE_REQUIRED');
    }
    if (!sourceType) {
      throw new BadRequestException('SOURCE_TYPE_REQUIRED');
    }
    return this.ingestion.ingestDocument(orgId, file, sourceType, sourceUrl);
  }

  @Get()
  async list(@CurrentOrg() orgId: string) {
    return this.ingestion.listDocs(orgId);
  }

  @Delete(':docId')
  async delete(@CurrentOrg() orgId: string, @Param('docId') docId: string) {
    return this.ingestion.deleteDoc(orgId, docId);
  }

  @Post('query')
  async queryKnowledge(
    @CurrentOrg() orgId: string,
    @Req() req: { body: { question: string; topK?: number } },
  ): Promise<KnowledgeChunkResult[]> {
    const { question, topK = 3 } = req.body;
    if (!question) {
      throw new BadRequestException('QUESTION_REQUIRED');
    }
    return this.query.query(orgId, question, topK);
  }

  // Vapi function calling endpoint - called during live calls. Brokers must not
  // be able to query another organization's knowledge base, so the org comes
  // from the authenticated token (the steady-state Vapi path goes through the
  // guarded /webhooks/vapi/tools/* tool handler instead).
  @Post('vapi/search')
  async vapiSearch(
    @CurrentOrg() orgId: string,
    @Body() body: { question: string; topK?: number },
  ) {
    const { question, topK = 3 } = body;
    if (!question) {
      return { results: [], error: 'question required' };
    }
    const results = await this.query.query(orgId, question, topK);
    return {
      results: results.map((r) => ({
        content: r.content,
        source: r.docName,
        score: r.score,
      })),
    };
  }
}