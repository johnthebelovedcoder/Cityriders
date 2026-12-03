import { UserRole } from '@cityrider/types';
import { BadRequestException } from '@nestjs/common';

import { AuthService } from './auth.service';
import { signCustomerInvite } from './customer-invite-token';

import type { TwoFactorService } from './two-factor.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { UsersService } from '../users/users.service';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';

describe('AuthService MFA login', () => {
  const makeService = (user: Record<string, unknown>, recoveryResults: number[] = []) => {
    const usersService = {
      findById: jest.fn().mockResolvedValue(user),
    } as unknown as UsersService;
    const jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      verify: jest.fn().mockReturnValue({
        sub: user.id,
        email: user.email,
        role: user.role,
        purpose: 'mfa_verify',
      }),
    } as unknown as JwtService;
    const configService = {
      get: jest.fn().mockReturnValue('7d'),
    } as unknown as ConfigService;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const recoveryCodeStore = {
      updateMany: jest.fn().mockImplementation(async () => ({
        count: recoveryResults.shift() ?? 0,
      })),
    };
    const prisma = {
      mfaRecoveryCode: recoveryCodeStore,
    } as unknown as PrismaService;
    const twoFactor = {
      hashRecoveryCode: jest.fn().mockReturnValue('recovery-hash'),
    } as unknown as TwoFactorService;

    return {
      service: new AuthService(
        usersService,
        jwtService,
        configService,
        audit,
        prisma,
        {} as NotificationsService,
        twoFactor,
      ),
      jwtService,
      audit,
      recoveryCodeStore,
    };
  };

  it.each([
    [UserRole.ADMINISTRATOR, false, 'mfa_setup'],
    [UserRole.DISPATCHER, true, 'mfa_verify'],
  ])('issues only an MFA challenge for %s accounts', async (role, mfaEnabled, purpose) => {
    const { service, jwtService, audit } = makeService({
      id: 'user-1',
      email: 'staff@example.com',
      role,
      status: 'ACTIVE',
      mfaEnabled,
    });

    const response = await service.login({ id: 'user-1', email: 'staff@example.com', role });

    expect(response).toEqual({
      requiresMfa: true,
      setupRequired: purpose === 'mfa_setup',
      challengeToken: 'signed-token',
    });
    expect(jwtService.sign).toHaveBeenCalledTimes(1);
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ purpose }),
      { expiresIn: '10m' },
    );
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('continues issuing tokens immediately for non-required roles', async () => {
    const { service, jwtService } = makeService({
      id: 'user-1',
      email: 'manager@example.com',
      role: UserRole.MANAGER,
      status: 'ACTIVE',
      mfaEnabled: false,
    });

    const response = await service.login({
      id: 'user-1',
      email: 'manager@example.com',
      role: UserRole.MANAGER,
    });

    expect(response).toEqual({ accessToken: 'signed-token', refreshToken: 'signed-token' });
    expect(jwtService.sign).toHaveBeenCalledTimes(2);
  });

  it('consumes recovery codes once and rejects reuse', async () => {
    const { service, recoveryCodeStore } = makeService(
      {
        id: 'user-1',
        email: 'dispatcher@example.com',
        role: UserRole.DISPATCHER,
        status: 'ACTIVE',
        mfaEnabled: true,
        mfaSecret: 'encrypted-secret',
      },
      [1, 0],
    );
    const challenge = 'valid-challenge';
    const recoveryCode = 'ABCD-EFGH-IJKL-MNOP';

    await expect(service.verifyMfa(challenge, recoveryCode)).resolves.toEqual({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
    });
    await expect(service.verifyMfa(challenge, recoveryCode)).rejects.toThrow(
      'Invalid verification code',
    );
    expect(recoveryCodeStore.updateMany).toHaveBeenCalledTimes(2);
    expect(recoveryCodeStore.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-1',
          tokenHash: 'recovery-hash',
          usedAt: null,
        }),
      }),
    );
  });
});

describe('AuthService password flows', () => {
  const inviteSecret = 'test-invite-secret';
  const makeService = () =>
    new AuthService(
      {} as UsersService,
      {} as JwtService,
      { getOrThrow: jest.fn().mockReturnValue(inviteSecret) } as unknown as ConfigService,
      {} as AuditService,
      {} as PrismaService,
      {} as NotificationsService,
      {} as TwoFactorService,
    );

  it.each(['', 'short'])('rejects reset passwords shorter than eight characters', async (password) => {
    const service = makeService();

    await expect(service.resetPassword('reset-token', password)).rejects.toThrow(
      BadRequestException,
    );
  });

  it.each(['', 'short'])('rejects invite passwords shorter than six characters', async (password) => {
    const service = makeService();
    const token = signCustomerInvite(
      {
        customerId: 'customer-1',
        email: 'customer@example.com',
        name: 'Example Customer',
        exp: Date.now() + 60_000,
      },
      inviteSecret,
    );

    await expect(service.acceptPortalInvite(token, password)).rejects.toThrow(
      BadRequestException,
    );
  });
});
