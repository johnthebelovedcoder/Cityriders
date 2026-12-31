import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { generateTrackingNumber } from '@cityrider/utils';
import { ConfigService } from '@nestjs/config';
import { brandedEmail, escapeHtml } from '../notifications/email-layout';
import { NotificationsService } from '../notifications/notifications.service';
import { InvoicesService } from '../invoices/invoices.service';
import { WarehouseService } from '../warehouse/warehouse.service';

@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
    private readonly warehouse: WarehouseService,
    private readonly invoices: InvoicesService,
  ) {}

  private async findCustomerByUserId(userId: string) {
    const [link] = await this.prisma.$queryRaw<Array<{ customerId: string | null }>>`SELECT "customerId" FROM "users" WHERE "id" = ${userId} LIMIT 1`;
    const customer = link?.customerId ? await this.prisma.customer.findUnique({ where: { id: link.customerId } }) : null;
    if (!customer) throw new NotFoundException('No customer account linked to this user');
    return customer;
  }

  /** The customer's own stock held at the warehouse. */
  async getStock(userId: string) {
    const customer = await this.findCustomerByUserId(userId);
    const { items } = await this.warehouse.getStock(customer.id);
    return items
      .filter((i) => i.isActive)
      .map((i) => ({ id: i.id, name: i.name, sku: i.sku, unit: i.unit, quantity: i.quantity, low: i.low }));
  }

  /** Stock in and out for this customer; internal notes stay hidden. */
  async getStockMovements(userId: string, limit?: number) {
    const customer = await this.findCustomerByUserId(userId);
    const rows = await this.warehouse.movements(customer.id, { limit });
    return rows.map((m) => ({
      id: m.id, type: m.type, itemName: m.item.name, unit: m.item.unit, quantity: m.quantity, balanceAfter: m.balanceAfter,
      occurredAt: m.occurredAt, recipientName: m.recipientName, reference: m.reference, reason: m.type === 'ADJUSTMENT' ? m.reason : null,
    }));
  }

  async getDashboard(userId: string) {
    const customer = await this.findCustomerByUserId(userId);

    const [total, byStatus, recent] = await Promise.all([
      this.prisma.package.count({ where: { senderId: customer.id } }),
      this.prisma.package.groupBy({ by: ['status'], where: { senderId: customer.id }, _count: { _all: true } }),
      this.prisma.package.findMany({
        where: { senderId: customer.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { recipient: { select: { name: true } } },
      }),
    ]);

    const count = (s: string) => byStatus.find((b) => b.status === s)?._count._all ?? 0;

    return {
      customer: { id: customer.id, name: customer.name, email: customer.email, phone: customer.phone },
      stats: {
        total,
        delivered: count('DELIVERED'),
        inProgress: byStatus.filter((b) => !['DELIVERED', 'DELIVERY_ATTEMPTED', 'FAILED', 'RETURNED', 'CANCELLED'].includes(b.status)).reduce((s, b) => s + b._count._all, 0),
        failed: count('DELIVERY_ATTEMPTED') + count('FAILED') + count('RETURNED'),
      },
      recent,
    };
  }

  private async findUserById(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('User account not found');
    return user;
  }

  async createDeliveryRequest(userId: string, dto: {
    recipientName: string;
    recipientPhone: string;
    pickupAddress?: string;
    destStreet?: string;
    destAddress?: string;
    destCity: string;
    description?: string;
    weight?: number;
  }) {
    if (!dto.recipientName || !dto.recipientPhone || !dto.destCity) {
      throw new BadRequestException('recipientName, recipientPhone and destCity are required');
    }

    const [customer, user] = await Promise.all([
      this.findCustomerByUserId(userId),
      this.findUserById(userId),
    ]);

    const street = dto.destStreet ?? dto.destAddress ?? '';

    const request = await this.prisma.$transaction(async (tx) => {
      const recipient = await tx.recipient.create({
        data: { name: dto.recipientName, phone: dto.recipientPhone, deliveryAddress: street },
      });

      let trackingNumber: string;
      for (let i = 0; i < 10; i++) {
        const tn = generateTrackingNumber();
        const existing = await tx.package.findUnique({ where: { trackingNumber: tn } });
        if (!existing) { trackingNumber = tn; break; }
      }
      if (!trackingNumber!) throw new Error('Could not generate tracking number');

      const pkg = await tx.package.create({
        data: {
          trackingNumber,
          description: dto.description,
          weight: dto.weight,
          destStreet: street,
          destCity: dto.destCity,
          destState: '',
          destCountry: 'NG',
          destPostalCode: '',
          originStreet: dto.pickupAddress ?? '',
          originCity: '',
          originState: '',
          originCountry: 'NG',
          originPostalCode: '',
          senderId: customer.id,
          recipientId: recipient.id,
          createdById: user.id,
          status: 'AWAITING_ASSIGNMENT' as any,
        },
      });

      await tx.packageStatusEvent.create({
        data: { packageId: pkg.id, status: 'AWAITING_ASSIGNMENT' as any, performedById: user.id, isCustomerVisible: true },
      });

      return {
        id: pkg.id,
        trackingNumber: pkg.trackingNumber,
        status: pkg.status,
        createdAt: pkg.createdAt,
        destCity: pkg.destCity,
        recipient: { name: dto.recipientName, phone: dto.recipientPhone },
      };
    });

    void this.confirmRequest(user.email, user.firstName, request.trackingNumber, dto.recipientName, dto.destCity);
    return request;
  }

  /** Tells the customer their request was received. Never blocks or fails the request. */
  private async confirmRequest(email: string, firstName: string, trackingNumber: string, recipientName: string, destCity: string) {
    try {
      const appUrl = this.config.get<string>('CUSTOMER_APP_URL') ?? this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
      await this.notifications.sendEmail(
        email,
        `Delivery request received — ${trackingNumber}`,
        brandedEmail({
          heading: 'We have your delivery request',
          bodyHtml: `<p style="margin:0 0 12px">Hi <strong>${escapeHtml(firstName)}</strong>,</p><p style="margin:0">Your request to deliver to <strong>${escapeHtml(recipientName)}</strong> in ${escapeHtml(destCity)} has been received. A dispatcher will confirm it shortly and assign a rider.</p>`,
          details: [{ label: 'Tracking number', value: trackingNumber, mono: true }],
          button: { label: 'View my shipments →', url: `${appUrl}/portal/packages` },
        }),
      );
    } catch {
      /* a failed confirmation email must not affect the request */
    }
  }

  async getInvoices(userId: string) {
    const customer = await this.findCustomerByUserId(userId);
    return this.prisma.invoice.findMany({
      where: { customerId: customer.id, status: { not: 'DRAFT' } },
      include: { _count: { select: { lineItems: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** One of this customer's own invoices (never a draft), without staff-only details. */
  async getInvoice(userId: string, id: string) {
    const customer = await this.findCustomerByUserId(userId);
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, customerId: customer.id, status: { not: 'DRAFT' } },
      include: { lineItems: true, payments: { orderBy: { recordedAt: 'asc' } } },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    const { notes: _notes, createdById: _by, ...rest } = invoice;
    return {
      ...rest,
      payments: invoice.payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, reference: p.reference, recordedAt: p.recordedAt })),
    };
  }

  async getInvoicePdf(userId: string, id: string) {
    const invoice = await this.getInvoice(userId, id);
    return { invoiceNumber: invoice.invoiceNumber, buffer: await this.invoices.generatePdf(id) };
  }

  async getStatement(userId: string) {
    const customer = await this.findCustomerByUserId(userId);
    const [invoices, adjustments] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { customerId: customer.id },
        include: { payments: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.$queryRaw<any[]>`SELECT "id", "amount", "reason", "effectiveAt" FROM "customer_account_adjustments" WHERE "customerId" = ${customer.id}`,
    ]);
    const transactions = invoices.flatMap((invoice) => [
      { date: invoice.createdAt, type: 'INVOICE', reference: invoice.invoiceNumber, description: `Invoice ${invoice.invoiceNumber}`, debit: Number(invoice.totalAmount), credit: 0 },
      ...invoice.payments.map((payment) => ({ date: payment.recordedAt, type: 'PAYMENT', reference: payment.reference, description: `Payment for ${invoice.invoiceNumber}`, debit: 0, credit: Number(payment.amount) })),
    ]);
    for (const adjustment of adjustments) {
      const amount = Number(adjustment.amount);
      transactions.push({ date: adjustment.effectiveAt, type: amount < 0 ? 'CREDIT' : 'ADJUSTMENT', reference: adjustment.id, description: adjustment.reason, debit: amount > 0 ? amount : 0, credit: amount < 0 ? Math.abs(amount) : 0 });
    }
    transactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    let balance = 0;
    const rows = transactions.map((row) => {
      balance += row.debit - row.credit;
      return { ...row, balance };
    });
    return { customer: { id: customer.id, name: customer.name }, openingBalance: 0, closingBalance: balance, rows };
  }

  async reschedulePackage(userId: string, packageId: string, requestedDate?: string) {
    if (!requestedDate) throw new BadRequestException('Choose a preferred delivery date and time');
    const reattemptAt = new Date(requestedDate);
    if (Number.isNaN(reattemptAt.getTime()) || reattemptAt.getTime() <= Date.now()) {
      throw new BadRequestException('Preferred delivery date and time must be in the future');
    }
    const [customer, user] = await Promise.all([
      this.findCustomerByUserId(userId),
      this.findUserById(userId),
    ]);
    const pkg = await this.prisma.package.findFirst({
      where: { id: packageId, senderId: customer.id },
    });
    if (!pkg) throw new NotFoundException('Package not found');
    if (!['DELIVERY_ATTEMPTED', 'RESCHEDULED'].includes(pkg.status as string)) {
      throw new BadRequestException('Only packages with a failed delivery attempt can be rescheduled');
    }

    const note = `Customer requested reattempt for ${reattemptAt.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`;

    await this.prisma.package.update({
      where: { id: packageId },
      data: {
        status: 'RESCHEDULED' as any,
        reattemptAt,
        statusHistory: {
          create: { status: 'RESCHEDULED' as any, note, reattemptAt, performedById: user.id, isCustomerVisible: true },
        },
      },
    });

    return { success: true, message: 'Reschedule request submitted' };
  }

  async getPackages(userId: string, query: { status?: string; from?: string; to?: string; page?: number; limit?: number } = {}) {
    const customer = await this.findCustomerByUserId(userId);
    const { status, from, to, page = 1, limit = 20 } = query;

    const where: any = { senderId: customer.id };
    if (status) where.status = status;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to + 'T23:59:59');
    }

    const [data, total] = await Promise.all([
      this.prisma.package.findMany({
        where,
        include: {
          recipient: { select: { name: true, deliveryAddress: true } },
          statusHistory: {
            where: { isCustomerVisible: true },
            orderBy: { createdAt: 'desc' }, take: 20,
            select: { status: true, failedReason: true, failureReasonCode: { select: { label: true } }, createdAt: true },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.package.count({ where }),
    ]);

    return { data, meta: { total, page, limit } };
  }
}
