import { NotFoundException } from '@nestjs/common';
import { TrackingService } from './tracking.service';

import type { PrismaService } from '../../prisma/prisma.service';

describe('TrackingService.track (public endpoint)', () => {
  function build(result: unknown) {
    const findUnique = jest.fn().mockResolvedValue(result);
    const prisma = { package: { findUnique } } as unknown as PrismaService;
    return { service: new TrackingService(prisma), findUnique };
  }

  it('never selects status notes, which staff write as internal remarks', async () => {
    const { service, findUnique } = build({ trackingNumber: 'CRD-1', statusHistory: [] });

    await service.track('crd-1');

    const { select } = findUnique.mock.calls[0][0];
    expect(select.statusHistory.select).toEqual({ status: true, createdAt: true });
    expect(select.statusHistory.where).toEqual({ isCustomerVisible: true });
  });

  it('does not select internal notes, recipient or sender details', async () => {
    const { service, findUnique } = build({ trackingNumber: 'CRD-1', statusHistory: [] });

    await service.track('CRD-1');

    const { select } = findUnique.mock.calls[0][0];
    expect(select).not.toHaveProperty('internalNotes');
    expect(select).not.toHaveProperty('recipient');
    expect(select).not.toHaveProperty('sender');
  });

  it('throws NotFound for an unknown tracking number', async () => {
    const { service } = build(null);

    await expect(service.track('CRD-NOPE')).rejects.toBeInstanceOf(NotFoundException);
  });
});
