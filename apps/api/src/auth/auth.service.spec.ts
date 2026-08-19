import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { ApiKeysService } from '../api-keys/api-keys.service';
import { UserRole } from '../generated/prisma/client';

jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed'),
  compare: jest.fn().mockResolvedValue(true),
}));

describe('AuthService', () => {
  let service: AuthService;
  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    organization: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const apiKeysService = {
    issue: jest.fn().mockResolvedValue({ apiKey: 'sk_live_test', keyId: 'key-1' }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: ApiKeysService, useValue: apiKeysService },
        {
          provide: JwtService,
          useValue: {
            signAsync: jest.fn().mockImplementation(async (_payload, options) =>
              `${options?.subject ?? 'subject'}.${options?.secret ?? 'secret'}`,
            ),
            verifyAsync: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: jest.fn((key: string) => {
              const values: Record<string, string> = {
                JWT_ACCESS_SECRET: 'access-secret',
                JWT_REFRESH_SECRET: 'refresh-secret',
                DATABASE_URL: 'postgresql://test',
              };
              return values[key];
            }),
            get: jest.fn((key: string) => {
              const values: Record<string, string> = {
                JWT_ACCESS_EXPIRES_IN: '15m',
                JWT_REFRESH_EXPIRES_IN: '7d',
              };
              return values[key];
            }),
          },
        },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    it('creates a broker organization + COURTRIER user and returns tokens', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.organization.create.mockResolvedValue({ id: 'org-1', name: 'Acme' });
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'admin@acme.io',
        passwordHash: 'hashed',
        role: UserRole.COURTIER,
        organizationId: 'org-1',
        firstName: null,
        lastName: null,
      });
      prisma.user.update.mockResolvedValue({});

      const result = await service.register({
        organizationName: 'Acme',
        email: 'Admin@Acme.IO',
        password: 'password123',
      });

      expect(result.user.email).toBe('admin@acme.io');
      expect(result.tokens.accessToken).toBeTruthy();
      expect(result.tokens.refreshToken).toBeTruthy();
    });

    it('rejects a duplicate email', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        service.register({ organizationName: 'Acme', email: 'a@b.io', password: 'password123' }),
      ).rejects.toThrow('EMAIL_ALREADY_REGISTERED');
    });
  });

  describe('login', () => {
    it('returns tokens for valid credentials', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'admin@acme.io',
        passwordHash: 'hashed',
        role: UserRole.COURTIER,
        organizationId: 'org-1',
        isActive: true,
        refreshTokenHash: null,
      });
      prisma.user.update.mockResolvedValue({});

      const result = await service.login({ email: 'admin@acme.io', password: 'password123' });

      expect(result.user.id).toBe('user-1');
      expect(result.tokens.accessToken).toBeTruthy();
    });

    it('fails for an inactive user', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        isActive: false,
        passwordHash: 'hashed',
      });

      await expect(service.login({ email: 'a@b.io', password: 'wrong' })).rejects.toThrow(
        'INVALID_CREDENTIALS',
      );
    });
  });
});