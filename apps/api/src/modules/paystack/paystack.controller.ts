import { BadRequestException, ConflictException, Controller, Post, Body, Param, Get, UseGuards, Request, NotFoundException, Headers, HttpCode, UnauthorizedException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PaystackService } from './paystack.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '@cityrider/types';
import { AuditService } from '../audit/audit.service';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

@ApiTags('Paystack')
@Controller('paystack')
export class PaystackController {
  constructor(
    private readonly paystackService: PaystackService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Post('initialize')
  @ApiBearerAuth()
  @UseGuards(ThrottlerGuard, JwtAuthGuard, RolesGuard)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Initialize a Paystack payment' })
  async initialize(@Body() body: { email: string; amount: number; packageId?: string; customerId?: string }, @Request() req: any) {
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const amount = Number(body?.amount);
    const amountKobo = Math.round(amount * 100);
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new BadRequestException('Enter a valid customer email');
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(amountKobo) || Math.abs(amount * 100 - amountKobo) > 1e-7) {
      throw new BadRequestException('Payment amount must be a positive value with no more than two decimal places');
    }

    let customerId = body.customerId || undefined;
    if (body.packageId) {
      const pkg = await this.prisma.package.findUnique({ where: { id: body.packageId }, select: { senderId: true } });
      if (!pkg) throw new NotFoundException('Package not found');
      if (customerId && customerId !== pkg.senderId) throw new BadRequestException('The selected customer does not own this package');
      customerId = pkg.senderId;
    }
    if (customerId && !(await this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } }))) {
      throw new NotFoundException('Customer not found');
    }

    const reference = `CR-${randomUUID()}`;
    const pendingPayment = await this.prisma.payment.create({
      data: {
        amount,
        currency: 'NGN',
        method: 'ONLINE',
        status: 'PENDING',
        reference,
        gatewayReference: reference,
        packageId: body.packageId || null,
        customerId: customerId ?? null,
        recordedById: req.user.id,
        paymentDate: new Date(),
        paymentType: 'DeliveryFee',
      },
    });

    try {
      const result = await this.paystackService.initialize(email, amountKobo, reference, {
        paymentId: pendingPayment.id,
        packageId: body.packageId,
        customerId,
      });
      if (result.reference !== reference) {
        throw new ConflictException('Paystack returned a different payment reference');
      }
      this.audit.log({ userId: req.user.id, action: 'CREATE', entity: 'Payment', entityId: pendingPayment.id, newValue: { status: 'PENDING', amount, reference, packageId: body.packageId ?? null, customerId: customerId ?? null } }).catch(() => void 0);
      return { ...result, reference, paymentId: pendingPayment.id };
    } catch (error) {
      await this.prisma.payment.update({
        where: { id: pendingPayment.id },
        data: { status: 'CANCELLED', notes: 'Paystack initialization failed' },
      });
      throw error;
    }
  }

  @Get('verify/:reference')
  @ApiBearerAuth()
  @UseGuards(ThrottlerGuard, JwtAuthGuard, RolesGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Verify a Paystack payment and record it' })
  async verify(@Param('reference') reference: string, @Request() req: any) {
    const tx = await this.paystackService.verify(reference);
    return this.recordVerifiedPayment(reference, tx, req.user.id);
  }

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reconcile Paystack charge notifications' })
  async webhook(
    @Headers('x-paystack-signature') signature: string | undefined,
    @Request() req: { rawBody?: Buffer },
    @Body() event: { event?: string; data?: { reference?: string } },
  ) {
    if (!this.paystackService.isValidWebhookSignature(req.rawBody, signature)) {
      throw new UnauthorizedException('Invalid Paystack webhook signature');
    }
    const reference = event?.event === 'charge.success' ? event.data?.reference : undefined;
    if (!reference) return { received: true };

    // Confirm with Paystack's API before changing ledger state. The webhook
    // signature authenticates delivery, and verification confirms transaction data.
    const tx = await this.paystackService.verify(reference);
    await this.recordVerifiedPayment(reference, tx);
    return { received: true };
  }

  private async recordVerifiedPayment(reference: string, tx: Awaited<ReturnType<PaystackService['verify']>>, actorUserId?: string) {
    if (tx.reference !== reference) throw new BadRequestException('Paystack returned a different transaction reference');
    if (tx.status !== 'success') return tx;

    let payment = await this.prisma.payment.findUnique({ where: { gatewayReference: reference } });
    if (!payment) {
      // Link records created by older versions so retries stay idempotent after deployment.
      const legacyPayment = await this.prisma.payment.findFirst({ where: { reference, method: 'ONLINE' } });
      if (legacyPayment) {
        await this.prisma.payment.updateMany({
          where: { id: legacyPayment.id, gatewayReference: null },
          data: { gatewayReference: reference },
        });
        payment = await this.prisma.payment.findUnique({ where: { gatewayReference: reference } });
      }
    }
    if (!payment) throw new NotFoundException('No payment was initialized for this Paystack reference');

    const verifiedAmount = tx.amount / 100;
    if (Number(payment.amount) !== verifiedAmount || payment.currency.toUpperCase() !== tx.currency.toUpperCase()) {
      throw new ConflictException('Verified transaction amount or currency does not match the initialized payment');
    }
    if (payment.status === 'COMPLETED') return { ...tx, paymentId: payment.id };
    if (payment.status !== 'PENDING') throw new ConflictException('This payment is no longer pending');

    const paidAt = tx.paid_at ? new Date(tx.paid_at) : new Date();
    const completed = await this.prisma.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'COMPLETED',
        amount: verifiedAmount,
        currency: tx.currency,
        notes: `Paystack: ${tx.gateway_response}`,
        paymentDate: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
      },
    });
    if (completed.count !== 1) {
      const latest = await this.prisma.payment.findUnique({ where: { id: payment.id } });
      if (latest?.status === 'COMPLETED') return { ...tx, paymentId: latest.id };
      throw new ConflictException('Payment state changed; refresh and try again');
    }
    this.audit.log({ userId: actorUserId ?? payment.recordedById, action: 'UPDATE', entity: 'Payment', entityId: payment.id, previousValue: { status: 'PENDING' }, newValue: { status: 'COMPLETED', amount: verifiedAmount, reference } }).catch(() => void 0);
    return { ...tx, paymentId: payment.id };
  }

  @Post('cancel/:reference')
  @UseGuards(ThrottlerGuard, JwtAuthGuard, RolesGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Roles(UserRole.ADMINISTRATOR, UserRole.MANAGER, UserRole.ACCOUNTANT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel an abandoned Paystack checkout' })
  async cancel(@Param('reference') reference: string) {
    await this.prisma.payment.updateMany({
      where: { gatewayReference: reference, method: 'ONLINE', status: 'PENDING' },
      data: { status: 'CANCELLED', notes: 'Paystack checkout cancelled by user' },
    });
    return { success: true };
  }
}
