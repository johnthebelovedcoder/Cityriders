import { BadRequestException } from '@nestjs/common';

import { AssignmentsService } from './assignments.service';

import type { PrismaService } from '../../prisma/prisma.service';

describe('AssignmentsService.assign', () => {
  it('rejects assignment to a terminal package', async () => {
    const tx = {
      package: {
        findUnique: jest.fn().mockResolvedValue({ id: 'package-1', status: 'CANCELLED' }),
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
    const service = new AssignmentsService(prisma);

    await expect(service.assign('package-1', 'rider-1', 'staff-1')).rejects.toThrow(
      BadRequestException,
    );
    expect(tx.assignment.findFirst).not.toHaveBeenCalled();
    expect(tx.package.updateMany).not.toHaveBeenCalled();
  });
});
