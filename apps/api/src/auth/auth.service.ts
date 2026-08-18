import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UserRole } from '../generated/prisma/client';
import { jwtExpiry } from './jwt-expiry';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string;
  firstName?: string | null;
  lastName?: string | null;
}

export interface RegisterResult {
  user: AuthUser;
  tokens: AuthTokens;
  apiKey: string;
}

interface TokenSubject {
  id: string;
  email: string;
  role: UserRole;
  organizationId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly apiKeys: ApiKeysService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResult> {
    const email = dto.email.toLowerCase();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('EMAIL_ALREADY_REGISTERED');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const organization = await this.prisma.organization.create({
      data: { name: dto.organizationName },
    });

    const { apiKey } = await this.apiKeys.issue(organization.id, 'default');

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        role: dto.role ?? UserRole.ADMIN,
        organizationId: organization.id,
      },
    });

    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    });
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    return { user: this.toAuthUser(user), tokens, apiKey };
  }

  async login(dto: LoginDto): Promise<{ user: AuthUser; tokens: AuthTokens }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('INVALID_CREDENTIALS');
    }

    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    });
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    return { user: this.toAuthUser(user), tokens };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    let subject: TokenSubject;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(refreshToken, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive || !user.refreshTokenHash) {
        throw new UnauthorizedException('INVALID_REFRESH_TOKEN');
      }
      const matches = await bcrypt.compare(refreshToken, user.refreshTokenHash);
      if (!matches) {
        throw new UnauthorizedException('INVALID_REFRESH_TOKEN');
      }
      subject = {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      };
    } catch {
      throw new UnauthorizedException('INVALID_REFRESH_TOKEN');
    }

    const tokens = await this.issueTokens(subject);
    await this.storeRefreshToken(subject.id, tokens.refreshToken);
    return tokens;
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
  }

  private async issueTokens(user: TokenSubject): Promise<AuthTokens> {
    const basePayload = {
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    };
    const accessToken = await this.jwt.signAsync(basePayload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: jwtExpiry(this.config.get<string>('JWT_ACCESS_EXPIRES_IN'), '15m'),
      subject: user.id,
    });
    const refreshToken = await this.jwt.signAsync(basePayload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: jwtExpiry(this.config.get<string>('JWT_REFRESH_EXPIRES_IN'), '7d'),
      subject: user.id,
    });
    return { accessToken, refreshToken };
  }

  private async storeRefreshToken(userId: string, refreshToken: string): Promise<void> {
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await this.prisma.user.update({ where: { id: userId }, data: { refreshTokenHash } });
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    role: UserRole;
    organizationId: string;
    firstName?: string | null;
    lastName?: string | null;
  }): AuthUser {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  }
}