import { BadRequestException } from '@nestjs/common';

import { PackagesService } from './packages.service';

import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { ConfigService } from '@nestjs/config';

describe('PackagesService.findAll', () => {
  const setup = () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      package: { findMany, count },
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );
    return { service, findMany, count };
  };

  it('converts pagination query strings to Prisma numbers', async () => {
    const { service, findMany } = setup();

    await service.findAll({
      page: '1',
      limit: '25',
      from: '2026-11-30',
      to: '2026-12-03',
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 25 }),
    );
  });

  it.each([
    ['page', { page: '0' }],
    ['limit', { limit: 'not-a-number' }],
    ['limit', { limit: '101' }],
  ])('rejects invalid %s values', async (_field, query) => {
    const { service } = setup();

    await expect(service.findAll(query)).rejects.toThrow(BadRequestException);
  });
});
