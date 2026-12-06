import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PackageStatus } from '@cityrider/types';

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

describe('PackagesService.getReconciliationPending', () => {
  it('returns counts for pending, reconciled, and all delivered packages', async () => {
    const packageFindMany = jest.fn().mockResolvedValue([{ id: 'package-1' }]);
    const packageCount = jest
      .fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(3);
    const prisma = {
      package: { findMany: packageFindMany, count: packageCount },
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );

    await expect(service.getReconciliationPending()).resolves.toEqual({
      data: [{ id: 'package-1' }],
      meta: { total: 1 },
      summary: { pending: 1, reconciled: 2, totalDelivered: 3 },
    });
    expect(packageCount).toHaveBeenNthCalledWith(2, {
      where: { status: 'DELIVERED', receiptReconciled: true },
    });
    expect(packageCount).toHaveBeenNthCalledWith(3, {
      where: { status: 'DELIVERED' },
    });
  });
});

describe('PackagesService.bulkUpdateStatus', () => {
  const setup = (packages: Array<{ id: string; status: string }>) => {
    const tx = {
      package: {
        findMany: jest.fn().mockResolvedValue(packages),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      packageStatusEvent: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );
    return { service, tx };
  };

  it('rejects transitions that are not allowed for every selected package', async () => {
    const { service, tx } = setup([{ id: 'package-1', status: 'REGISTERED' }]);

    await expect(
      service.bulkUpdateStatus(['package-1'], 'DISPATCHED', 'staff-1'),
    ).rejects.toThrow(BadRequestException);
    expect(tx.package.updateMany).not.toHaveBeenCalled();
    expect(tx.packageStatusEvent.create).not.toHaveBeenCalled();
  });

  it.each(['DELIVERY_ATTEMPTED', 'FAILED', 'DELIVERED'])(
    'does not bulk apply %s without required evidence',
    async (status) => {
      const { service, tx } = setup([{ id: 'package-1', status: 'OUT_FOR_DELIVERY' }]);

      await expect(
        service.bulkUpdateStatus(['package-1'], status, 'staff-1'),
      ).rejects.toThrow(BadRequestException);
      expect(tx.package.findMany).not.toHaveBeenCalled();
      expect(tx.package.updateMany).not.toHaveBeenCalled();
    },
  );

  it('updates valid packages conditionally and records internal status history', async () => {
    const { service, tx } = setup([{ id: 'package-1', status: 'ASSIGNED' }]);

    await expect(
      service.bulkUpdateStatus(['package-1'], 'ON_HOLD', 'staff-1'),
    ).resolves.toEqual({ ok: true, updated: 1 });
    expect(tx.package.updateMany).toHaveBeenCalledWith({
      where: { id: 'package-1', status: 'ASSIGNED' },
      data: { status: 'ON_HOLD' },
    });
    expect(tx.packageStatusEvent.create).toHaveBeenCalledWith({
      data: {
        packageId: 'package-1',
        status: 'ON_HOLD',
        performedById: 'staff-1',
        isCustomerVisible: false,
      },
    });
  });
});

describe('PackagesService.assignRider', () => {
  const setup = (rider: { status: string } | null) => {
    const prisma = {
      rider: { findUnique: jest.fn().mockResolvedValue(rider) },
      $transaction: jest.fn(),
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );
    return { service, prisma };
  };

  it('returns not found when the rider does not exist', async () => {
    const { service, prisma } = setup(null);

    await expect(service.assignRider('package-1', 'rider-1', 'staff-1')).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an inactive rider before changing the assignment', async () => {
    const { service, prisma } = setup({ status: 'INACTIVE' });

    await expect(service.assignRider('package-1', 'rider-1', 'staff-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not reassign a terminal package', async () => {
    const tx = {
      package: {
        findUnique: jest.fn().mockResolvedValue({ id: 'package-1', status: 'DELIVERED' }),
        updateMany: jest.fn(),
      },
      assignment: { findFirst: jest.fn() },
    };
    const prisma = {
      rider: { findUnique: jest.fn().mockResolvedValue({ status: 'ACTIVE' }) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );

    await expect(service.assignRider('package-1', 'rider-1', 'staff-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(tx.assignment.findFirst).not.toHaveBeenCalled();
    expect(tx.package.updateMany).not.toHaveBeenCalled();
  });
});

describe('PackagesService.updateStatus', () => {
  it('requires proof before staff can mark a package delivered', async () => {
    const prisma = {
      package: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'package-1',
          status: 'OUT_FOR_DELIVERY',
          proofOfDelivery: null,
        }),
      },
      $transaction: jest.fn(),
    } as unknown as PrismaService;
    const service = new PackagesService(
      prisma,
      {} as NotificationsService,
      {} as AuditService,
      {} as ConfigService,
    );

    await expect(
      service.updateStatus('package-1', PackageStatus.DELIVERED, undefined, 'staff-1'),
    ).rejects.toThrow('Submit a delivery photo or recipient signature');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
