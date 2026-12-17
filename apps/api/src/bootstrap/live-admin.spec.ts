import { UserRole, UserStatus } from '@cityrider/database';
import * as bcrypt from 'bcryptjs';

import { ensureLiveAdministrator } from './live-admin';

import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../prisma/prisma.service';

describe('ensureLiveAdministrator', () => {
  it('creates a bootstrap administrator without changing an existing account', async () => {
    const values: Record<string, string> = {
      LIVE_ADMIN_EMAIL: ' admin@example.com ',
      LIVE_ADMIN_PASSWORD: 'bootstrap-password',
    };
    const configService = {
      get: jest.fn((key: string) => values[key]),
    } as unknown as ConfigService;
    const upsert = jest.fn().mockResolvedValue({ id: 'user-1' });
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = { user: { findUnique, upsert } } as unknown as PrismaService;

    await expect(ensureLiveAdministrator(prisma, configService)).resolves.toBe(true);

    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: 'admin@example.com' },
      update: {},
      create: expect.objectContaining({
        firstName: 'Live',
        lastName: 'Administrator',
        email: 'admin@example.com',
        password: expect.any(String),
        role: UserRole.ADMINISTRATOR,
        status: UserStatus.ACTIVE,
      }),
    }));
    const upsertInput = upsert.mock.calls[0]?.[0];
    expect(await bcrypt.compare('bootstrap-password', upsertInput.create.password)).toBe(true);
  });

  it('skips provisioning when credentials are missing', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const upsert = jest.fn();
    const prisma = { user: { upsert } } as unknown as PrismaService;

    await expect(ensureLiveAdministrator(prisma, configService)).resolves.toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });
});
