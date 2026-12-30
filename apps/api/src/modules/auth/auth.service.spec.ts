import { UserRole } from '@cityrider/types';
import { BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';

import { AuthService } from './auth.service';
import { signCustomerInvite } from './customer-invite-token';
import { passwordFingerprint, signUserInvite } from './user-invite-token';

import type { TwoFactorService } from './two-factor.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { UsersService } from '../users/users.service';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';

jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_DAY_AT_MIDNIGHT: '0 0 * * *' },
}));

describe('AuthService MFA login', () => {
  const makeService = (
    user: Record<string, unknown>,
    recoveryResults: number[] = [],
    verifiedPayload?: Record<string, unknown>,
    session?: Record<string, unknown> | null,
    mfaFeatureEnabled = true,
  ) => {
    const usersService = {
      findById: jest.fn().mockResolvedValue(user),
    } as unknown as UsersService;
    const jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      decode: jest.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 7 * 86400 }),
      verify: jest.fn().mockReturnValue(verifiedPayload ?? {
        sub: user.id,
        email: user.email,
        role: user.role,
        purpose: 'mfa_verify',
      }),
    } as unknown as JwtService;
    const configService = {
      get: jest.fn().mockImplementation((key: string) =>
        key === 'MFA_ENABLED' ? (mfaFeatureEnabled ? 'true' : 'false') : '7d',
      ),
    } as unknown as ConfigService;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const recoveryCodeStore = {
      updateMany: jest.fn().mockImplementation(async () => ({
        count: recoveryResults.shift() ?? 0,
      })),
    };
    const authSessionStore = {
      create: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(session ?? null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const prisma = {
      mfaRecoveryCode: recoveryCodeStore,
      authSession: authSessionStore,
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
      authSessionStore,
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

    const response = await service.login({ id: 'user-1', email: 'staff@example.com', role, status: 'ACTIVE', firstName: 'Staff', lastName: 'User', mfaEnabled });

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

  it('issues tokens directly when MFA is disabled', async () => {
    const { service, jwtService, audit } = makeService({
      id: 'user-1',
      email: 'admin@example.com',
      role: UserRole.ADMINISTRATOR,
      status: 'ACTIVE',
      mfaEnabled: true,
    }, [], undefined, null, false);

    const response = await service.login({
      id: 'user-1',
      email: 'admin@example.com',
      role: UserRole.ADMINISTRATOR,
      status: 'ACTIVE',
      firstName: 'Admin',
      lastName: 'User',
      mfaEnabled: true,
    });

    expect(response).toMatchObject({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
      user: { id: 'user-1', role: UserRole.ADMINISTRATOR },
    });
    expect(jwtService.sign).toHaveBeenCalledTimes(2);
    expect(audit.log).toHaveBeenCalled();
  });

  it('continues issuing tokens immediately for non-required roles', async () => {
    const { service, jwtService, authSessionStore } = makeService({
      id: 'user-1',
      email: 'manager@example.com',
      role: UserRole.MANAGER,
      status: 'ACTIVE',
      firstName: 'Manager',
      lastName: 'User',
      mfaEnabled: false,
    });

    const response = await service.login({
      id: 'user-1',
      email: 'manager@example.com',
      role: UserRole.MANAGER,
      status: 'ACTIVE',
      firstName: 'Manager',
      lastName: 'User',
      mfaEnabled: false,
    });

    expect(response).toMatchObject({
      accessToken: 'signed-token',
      refreshToken: 'signed-token',
      user: { id: 'user-1', email: 'manager@example.com', role: UserRole.MANAGER },
    });
    expect(jwtService.sign).toHaveBeenCalledTimes(2);
    expect(authSessionStore.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId: 'user-1', refreshTokenHash: expect.any(String), expiresAt: expect.any(Date) }),
    }));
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
      user: { id: 'user-1', email: 'dispatcher@example.com', role: UserRole.DISPATCHER, firstName: '', lastName: '' },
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

  it('refreshes an active session without creating a parallel session', async () => {
    const refreshToken = 'valid-refresh-token';
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const now = new Date();
    const { service, authSessionStore, jwtService } = makeService(
      { id: 'user-1', email: 'manager@example.com', role: UserRole.MANAGER, status: 'ACTIVE' },
      [],
      { sub: 'user-1', email: 'manager@example.com', role: UserRole.MANAGER, sid: 'session-1' },
      { id: 'session-1', userId: 'user-1', refreshTokenHash, revokedAt: null, expiresAt: new Date(now.getTime() + 60_000) },
    );

    await expect(service.refresh(refreshToken)).resolves.toMatchObject({
      accessToken: 'signed-token',
      refreshToken,
      user: { id: 'user-1', email: 'manager@example.com' },
    });
    expect(jwtService.sign).toHaveBeenCalledWith(expect.objectContaining({ sid: 'session-1' }));
    expect(authSessionStore.create).not.toHaveBeenCalled();
  });

  it('refreshes an MFA-required account when MFA is disabled', async () => {
    const refreshToken = 'valid-refresh-token';
    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const now = new Date();
    const { service, jwtService } = makeService(
      {
        id: 'user-1',
        email: 'admin@example.com',
        role: UserRole.ADMINISTRATOR,
        status: 'ACTIVE',
        mfaEnabled: true,
      },
      [],
      { sub: 'user-1', email: 'admin@example.com', role: UserRole.ADMINISTRATOR, sid: 'session-1' },
      {
        id: 'session-1',
        userId: 'user-1',
        refreshTokenHash,
        revokedAt: null,
        expiresAt: new Date(now.getTime() + 60_000),
      },
      false,
    );

    await expect(service.refresh(refreshToken)).resolves.toMatchObject({
      accessToken: 'signed-token',
      refreshToken,
      user: { id: 'user-1', email: 'admin@example.com' },
    });
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.not.objectContaining({ mfaVerified: true }),
    );
  });

  it('revokes only the session identified by the supplied refresh token', async () => {
    const refreshToken = 'valid-refresh-token';
    const { service, authSessionStore } = makeService(
      { id: 'user-1', email: 'manager@example.com', role: UserRole.MANAGER, status: 'ACTIVE' },
      [],
      { sub: 'user-1', sid: 'session-1' },
    );

    await service.logout(refreshToken);
    expect(authSessionStore.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'session-1', userId: 'user-1', revokedAt: null, refreshTokenHash: expect.any(String) }),
      data: { revokedAt: expect.any(Date) },
    }));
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

describe('AuthService staff invite', () => {
  const secret = 'staff-invite-secret';
  const placeholderHash = 'placeholder-password-hash';

  const build = (userOverrides: Record<string, unknown> = {}) => {
    const user = {
      id: 'user-1', email: 'rider@example.com', firstName: 'Ada', lastName: 'Obi',
      role: 'RIDER', status: 'ACTIVE', mfaEnabled: false, password: placeholderHash, ...userOverrides,
    };
    const usersService = { findByEmail: jest.fn().mockResolvedValue(user) } as unknown as UsersService;
    const jwtService = {
      sign: jest.fn().mockReturnValue('signed-token'),
      decode: jest.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 }),
    } as unknown as JwtService;
    const configService = {
      getOrThrow: jest.fn().mockReturnValue(secret),
      get: jest.fn().mockImplementation((key: string) => (key === 'MFA_ENABLED' ? 'false' : '7d')),
    } as unknown as ConfigService;
    const prisma = {
      user: { update: jest.fn().mockResolvedValue({}) },
      authSession: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as PrismaService;
    const service = new AuthService(
      usersService, jwtService, configService, { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService, prisma, {} as NotificationsService, {} as TwoFactorService,
    );
    return { service, prisma };
  };

  const inviteFor = (hash: string) => signUserInvite(
    { userId: 'user-1', email: 'rider@example.com', name: 'Ada Obi', fp: passwordFingerprint(hash), exp: Date.now() + 60_000 },
    secret,
  );

  it('sets the password and signs the new rider in', async () => {
    const { service, prisma } = build();
    const result = await service.acceptPortalInvite(inviteFor(placeholderHash), 'a-good-password');
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-1' } }));
    expect(result).toMatchObject({ firstName: 'Ada', lastName: 'Obi' });
    expect(result).toHaveProperty('accessToken');
  });

  it('rejects a link once the password has already been set', async () => {
    const { service } = build({ password: 'a-different-hash' });
    await expect(service.acceptPortalInvite(inviteFor(placeholderHash), 'a-good-password')).rejects.toThrow(BadRequestException);
  });
});
