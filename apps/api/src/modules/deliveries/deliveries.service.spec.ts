import { DeliveriesService } from './deliveries.service';

import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { TrackingGateway } from '../tracking/tracking.gateway';

describe('DeliveriesService', () => {
  it('uses the configured frontend URL in delivery status notifications', async () => {
    const tx = {
      package: { update: jest.fn().mockResolvedValue(undefined) },
      packageStatusEvent: { create: jest.fn().mockResolvedValue(undefined) },
      deliveryAttempt: { create: jest.fn().mockResolvedValue(undefined) },
    };
    const pkg = {
      id: 'package-1',
      status: 'OUT_FOR_DELIVERY',
      trackingNumber: 'CR123456',
      recipient: { phone: '+123456789', email: 'recipient@example.com' },
    };
    const prisma = {
      package: { findUnique: jest.fn().mockResolvedValue(pkg) },
      rider: { findUnique: jest.fn().mockResolvedValue({ id: 'rider-1' }) },
      assignment: { findFirst: jest.fn().mockResolvedValue({ id: 'assignment-1' }) },
      proofOfDelivery: { findUnique: jest.fn().mockResolvedValue({ id: 'proof-1' }) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
      ),
    } as unknown as PrismaService;
    const notifications = {
      notifyPackageStatus: jest.fn().mockResolvedValue(undefined),
    } as unknown as NotificationsService;
    const config = {
      get: jest.fn((key: string, defaultValue?: string) =>
        key === 'NEXT_PUBLIC_APP_URL' ? 'https://cityriders.onrender.com' : defaultValue,
      ),
    } as unknown as ConfigService;
    const gateway = {
      broadcastPackageStatus: jest.fn(),
    } as unknown as TrackingGateway;
    const service = new DeliveriesService(prisma, notifications, config, gateway);

    await service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1');

    expect(notifications.notifyPackageStatus).toHaveBeenCalledWith(
      '+123456789',
      'recipient@example.com',
      'CR123456',
      'DELIVERED',
      'https://cityriders.onrender.com',
      expect.any(Object),
    );
  });
});

describe('DeliveriesService cash on delivery', () => {
  const build = (codAmount: number | null) => {
    const tx = {
      package: { update: jest.fn().mockResolvedValue(undefined) },
      packageStatusEvent: { create: jest.fn().mockResolvedValue(undefined) },
      deliveryAttempt: { create: jest.fn().mockResolvedValue(undefined) },
      cODRemittance: { upsert: jest.fn().mockResolvedValue(undefined) },
    };
    const pkg = {
      id: 'package-1', status: 'OUT_FOR_DELIVERY', trackingNumber: 'CR1', codAmount,
      recipient: { phone: '+1', email: null },
    };
    const prisma = {
      package: { findUnique: jest.fn().mockResolvedValue(pkg) },
      rider: { findUnique: jest.fn().mockResolvedValue({ id: 'rider-1' }) },
      assignment: { findFirst: jest.fn().mockResolvedValue({ id: 'a1' }) },
      proofOfDelivery: { findUnique: jest.fn().mockResolvedValue({ id: 'proof-1' }) },
      $transaction: jest.fn((cb: (t: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;
    const notifications = { notifyPackageStatus: jest.fn().mockResolvedValue(undefined) } as unknown as NotificationsService;
    const config = { get: jest.fn() } as unknown as ConfigService;
    return { tx, service: new DeliveriesService(prisma, notifications, config, { broadcastPackageStatus: jest.fn() } as unknown as TrackingGateway) };
  };

  it('requires the cash amount to deliver a cash-on-delivery package', async () => {
    const { service, tx } = build(5000);
    await expect(service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1')).rejects.toThrow(/cash collected/i);
    expect(tx.package.update).not.toHaveBeenCalled();
  });

  it('records the collected cash against the rider', async () => {
    const { service, tx } = build(5000);
    await service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1', undefined, 4500);
    expect(tx.cODRemittance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { packageId: 'package-1' },
      create: { riderId: 'rider-1', packageId: 'package-1', expectedAmount: 5000, collectedAmount: 4500 },
    }));
  });

  it('rejects a negative or non-numeric amount', async () => {
    const { service } = build(5000);
    await expect(service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1', undefined, -1)).rejects.toThrow();
    await expect(service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1', undefined, 'abc')).rejects.toThrow();
  });

  it('does not ask for cash on a normal package', async () => {
    const { service, tx } = build(null);
    await service.updateStatus('package-1', 'DELIVERED', undefined, undefined, 'user-1');
    expect(tx.cODRemittance.upsert).not.toHaveBeenCalled();
  });
});
