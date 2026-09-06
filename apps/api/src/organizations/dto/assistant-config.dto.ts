import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateAssistantConfigDto {
  @ApiPropertyOptional({ description: "Clé API Vapi de l'organisation (jamais retournée en clair)" })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  vapiApiKey?: string;

  @ApiPropertyOptional({ description: "ID de l'assistant Vapi (ex: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vapiAssistantId?: string;

  @ApiPropertyOptional({ description: "Numéro d'appelant au format E.164 (ex: +33612345678)" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^\+[1-9]\d{7,14}$/, { message: 'twilioNumber must be E.164 (e.g. +33612345678)' })
  twilioNumber?: string;
}
