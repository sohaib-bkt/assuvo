import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { WEBHOOK_EVENTS, WebhookEventType } from '../webhook-events';

export class CreateWebhookEndpointDto {
  @IsString()
  @Matches(/^https?:\/\/.+/, { message: 'url must start with http(s)://' })
  url!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsIn(WEBHOOK_EVENTS as readonly WebhookEventType[], { each: true })
  @Type(() => String)
  events!: WebhookEventType[];
}

export class UpdateWebhookEndpointDto {
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\/.+/, { message: 'url must start with http(s)://' })
  url?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(WEBHOOK_EVENTS as readonly WebhookEventType[], { each: true })
  @Type(() => String)
  events?: WebhookEventType[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
