import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@cityrider/types';

import { PaystackController } from './paystack.controller';

import type { PrismaService } from '../../prisma/prisma.service';
import type { PaystackService } from './paystack.service';
import type { AuditService } from '../audit/audit.service';

jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
  CronExpression: { EVERY_DAY_AT_MIDNIGHT: '0 0 * * *' },
}));

describe('PaystackController verification', () => {
  const makeController = () => {
    const pendingPayment = {
      id: 'payment-1',
      amount: 2500,
      currency: 'NGN',
      method: 'ONLINE',
      status: 'PENDING',
      reference: 'CR-reference',
      gatewayReference: 'CR-reference',
      packageId: 'package-1',
      customerId: 'customer-1',
      recordedById: 'user-1',
    };
    const payment = {
      findUnique: jest.fn().mockResolvedValue(pendingPayment),
      findFirst: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const prisma = { payment } as unknown as PrismaService;
    const paystackService = {
      isValidWebhookSignature: jest.fn().mockReturnValue(true),
      verify: jest.fn().mockResolvedValue({
        status: 'success',
        amount: 250_000,
        currency: 'NGN',
        reference: 'CR-reference',
        gateway_response: 'Approved',
      }),
    } as unknown as PaystackService;
    const audit = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    return { controller: new PaystackController(paystackService, prisma, audit), payment, paystackService, pendingPayment };
  };

  it('completes an initialized payment once and treats later verification as idempotent', async () => {
    const { controller, payment } = makeController();
    const actor = { user: { id: 'user-1', role: UserRole.ACCOUNTANT } };

    await expect(controller.verify('CR-reference', actor)).resolves.toMatchObject({ paymentId: 'payment-1' });
    expect(payment.updateMany).toHaveBeenCalledTimes(1);

    payment.findUnique.mockResolvedValueOnce({ ...makeController().pendingPayment, status: 'COMPLETED' });
    await expect(controller.verify('CR-reference', actor)).resolves.toMatchObject({ paymentId: 'payment-1' });
    expect(payment.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects a verified amount that differs from the initialized amount', async () => {
    const { controller, payment, paystackService } = makeController();
    (paystackService.verify as jest.Mock).mockResolvedValue({
      status: 'success', amount: 249_999, currency: 'NGN', reference: 'CR-reference', gateway_response: 'Approved',
    });

    await expect(controller.verify('CR-reference', { user: { id: 'user-1' } })).rejects.toThrow(ConflictException);
    expect(payment.updateMany).not.toHaveBeenCalled();
  });

  it('accepts signed charge notifications and reconciles through Paystack verification', async () => {
    const { controller, payment, paystackService } = makeController();
    await expect(controller.webhook('signed', { rawBody: Buffer.from('{}') }, {
      event: 'charge.success', data: { reference: 'CR-reference' },
    })).resolves.toEqual({ received: true });
    expect(paystackService.verify).toHaveBeenCalledWith('CR-reference');
    expect(payment.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects webhook requests with an invalid signature', async () => {
    const { controller, paystackService } = makeController();
    (paystackService.isValidWebhookSignature as jest.Mock).mockReturnValue(false);
    await expect(controller.webhook('invalid', { rawBody: Buffer.from('{}') }, { event: 'charge.success' }))
      .rejects.toThrow(UnauthorizedException);
    expect(paystackService.verify).not.toHaveBeenCalled();
  });
});
