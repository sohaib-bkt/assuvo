import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateAssistantConfigDto {
  @ApiPropertyOptional({ description: "ID de l'assistant Vapi (ex: asst_xxxxx)" })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  vapiAssistantId?: string;

  @ApiPropertyOptional({ description: "Numéro Twilio au format E.164 (ex: +33939202236)" })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  twilioNumber?: string;
}