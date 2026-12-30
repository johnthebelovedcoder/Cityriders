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
