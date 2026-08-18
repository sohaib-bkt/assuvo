import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';

export interface ApiKeyRequestContext {
  organizationId: string;
  apiKeyId: string;
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authorization = request.headers.authorization as string | undefined;

    if (!authorization || !authorization.startsWith('Bearer ')) {
      throw new UnauthorizedException('MISSING_API_KEY');
    }

    const key = authorization.slice('Bearer '.length).trim();
    const result = await this.apiKeysService.verify(key);
    if (!result) {
      throw new UnauthorizedException('INVALID_API_KEY');
    }

    request.apiKeyContext = {
      organizationId: result.organizationId,
      apiKeyId: result.keyId,
    } satisfies ApiKeyRequestContext;

    return true;
  }
}