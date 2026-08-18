import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { ApiKeyRequestContext } from '../../../api-keys/api-key.guard';

export const CurrentApiKey = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ApiKeyRequestContext => {
    const request = ctx.switchToHttp().getRequest();
    return request.apiKeyContext as ApiKeyRequestContext;
  },
);