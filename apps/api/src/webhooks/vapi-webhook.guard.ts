import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

@Injectable()
export class VapiWebhookGuard implements CanActivate {
  private readonly secret: string | undefined;

  constructor(config: ConfigService) {
    this.secret = config.get<string>('VAPI_WEBHOOK_SECRET');
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.secret) {
      // Dev mode only: no secret configured, accept webhooks so the flow can
      // be tested. In production a missing secret is a hard failure.
      if (process.env.NODE_ENV === 'production') {
        throw new UnauthorizedException('VAPI_WEBHOOK_SECRET_NOT_CONFIGURED');
      }
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const signature = request.headers['x-vapi-signature'] as string | undefined;
    if (!signature) {
      throw new UnauthorizedException('MISSING_VAPI_SIGNATURE');
    }

    const rawBody = request.rawBody ?? (request.body ? JSON.stringify(request.body) : '');
    const expected = createHmac('sha256', this.secret).update(rawBody).digest('hex');
    const given = (signature.startsWith('vv-') ? signature.slice(3) : signature).trim();

    const valid = (() => {
      try {
        return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(given, 'hex'));
      } catch {
        return false;
      }
    })();
    if (!valid) {
      throw new UnauthorizedException('INVALID_VAPI_SIGNATURE');
    }
    return true;
  }
}