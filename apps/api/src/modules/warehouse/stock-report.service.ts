import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { buildStockReport, StockReport } from './stock-report';
import { renderStockReportEmail } from './stock-report-email';
import { defaultReportPeriod } from './stock-rules';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

@Injectable()
export class StockReportService {
  private readonly logger = new Logger(StockReportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async report(customerId: string, from?: string, to?: string): Promise<StockReport> {
    const period = defaultReportPeriod();
    const start = from ? new Date(from) : period.from;
    const end = to ? new Date(to) : period.to;
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) throw new BadRequestException('Choose a valid period');
    const items = await this.prisma.stockItem.findMany({ where: { customerId }, orderBy: { name: 'asc' } });
    const movements = await this.prisma.stockMovement.findMany({ where: { customerId, occurredAt: { lte: end } } });
    return buildStockReport(items, movements, start, end);
  }

  async preview(customerId: string, from?: string, to?: string) {
    const customer = await this.customer(customerId);
    return { to: customer.email, ...renderStockReportEmail(customer.name, await this.report(customerId, from, to), this.portalUrl()) };
  }

  /** Emails the report to the customer now. */
  async send(customerId: string, from?: string, to?: string) {
    const customer = await this.customer(customerId);
    if (!customer.email) throw new BadRequestException('This customer has no email address on file');
    const { subject, html } = renderStockReportEmail(customer.name, await this.report(customerId, from, to), this.portalUrl());
    const sent = await this.notifications.sendEmail(customer.email, subject, html);
    if (!sent) throw new BadRequestException('The email could not be sent, try again shortly');
    await this.prisma.customer.update({ where: { id: customerId }, data: { stockReportLastSentAt: new Date() } });
    return { sent: true, to: customer.email };
  }

  async updateSettings(customerId: string, dto: { enabled?: boolean; day?: number }) {
    await this.customer(customerId);
    if (dto.day !== undefined && (!Number.isInteger(dto.day) || dto.day < 0 || dto.day > 6)) throw new BadRequestException('Choose a day of the week');
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { stockReportEnabled: dto.enabled, stockReportDay: dto.day },
      select: { stockReportEnabled: true, stockReportDay: true, stockReportLastSentAt: true },
    });
  }

  /** Every morning at 8, send the reports due today (once per customer per week). */
  @Cron('0 8 * * *', { timeZone: 'Africa/Lagos' })
  async sendDueReports() {
    const today = WEEKDAYS.indexOf(new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Africa/Lagos' }).format(new Date()));
    const dueCustomers = await this.prisma.customer.findMany({ where: { stockReportEnabled: true, stockReportDay: today, email: { not: null } }, select: { id: true, stockReportLastSentAt: true } });
    const sixDaysAgo = Date.now() - 6 * 24 * 60 * 60 * 1000;
    for (const c of dueCustomers) {
      if (c.stockReportLastSentAt && c.stockReportLastSentAt.getTime() > sixDaysAgo) continue;
      try {
        await this.send(c.id);
      } catch (err) {
        this.logger.error(`Weekly stock report failed for customer ${c.id}: ${(err as Error).message}`);
      }
    }
  }

  private async customer(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id }, select: { id: true, name: true, email: true } });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  private portalUrl() {
    const base = this.config.get<string>('CUSTOMER_APP_URL') ?? this.config.get<string>('APP_URL');
    return base ? `${base.replace(/\/$/, '')}/portal/stock` : undefined;
  }
}
