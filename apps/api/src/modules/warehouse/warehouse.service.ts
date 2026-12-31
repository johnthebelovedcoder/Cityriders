import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { cleanText, mergeLines, parseOccurredAt, parseQuantity } from './stock-rules';

export interface ReceiveLine { itemId?: string; name?: string; sku?: string; unit?: string; lowStockThreshold?: number; quantity: number }

@Injectable()
export class WarehouseService {
  constructor(private readonly prisma: PrismaService) {}

  /** Customers that have goods in the warehouse, with a one-line summary each. */
  async overview() {
    const customers = await this.prisma.customer.findMany({
      where: { stockItems: { some: {} } },
      select: { id: true, name: true, stockReportEnabled: true, stockItems: { where: { isActive: true }, select: { quantity: true, lowStockThreshold: true } } },
      orderBy: { name: 'asc' },
    });
    return customers.map((c) => ({
      customerId: c.id,
      name: c.name,
      itemCount: c.stockItems.length,
      totalUnits: c.stockItems.reduce((s, i) => s + i.quantity, 0),
      lowStockCount: c.stockItems.filter((i) => i.lowStockThreshold != null && i.quantity <= i.lowStockThreshold).length,
      reportEnabled: c.stockReportEnabled,
    }));
  }

  async getStock(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, email: true, stockReportEnabled: true, stockReportDay: true, stockReportLastSentAt: true },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    const items = await this.prisma.stockItem.findMany({ where: { customerId }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }] });
    return { customer, items: items.map((i) => ({ ...i, low: i.lowStockThreshold != null && i.quantity <= i.lowStockThreshold })) };
  }

  async createItem(customerId: string, dto: { name?: string; sku?: string; unit?: string; lowStockThreshold?: number }) {
    const name = cleanText(dto.name, 120);
    if (!name) throw new BadRequestException('Give the item a name');
    await this.assertCustomer(customerId);
    const exists = await this.prisma.stockItem.findUnique({ where: { customerId_name: { customerId, name } } });
    if (exists) throw new BadRequestException(`${name} is already in this customer's list`);
    return this.prisma.stockItem.create({
      data: { customerId, name, sku: cleanText(dto.sku, 60), unit: cleanText(dto.unit, 20) ?? 'pcs', lowStockThreshold: this.threshold(dto.lowStockThreshold) },
    });
  }

  async updateItem(itemId: string, dto: { name?: string; sku?: string; unit?: string; lowStockThreshold?: number | null; isActive?: boolean }) {
    const item = await this.prisma.stockItem.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Item not found');
    const name = dto.name === undefined ? undefined : cleanText(dto.name, 120);
    if (dto.name !== undefined && !name) throw new BadRequestException('Give the item a name');
    return this.prisma.stockItem.update({
      where: { id: itemId },
      data: {
        name,
        sku: dto.sku === undefined ? undefined : cleanText(dto.sku, 60) ?? null,
        unit: dto.unit === undefined ? undefined : cleanText(dto.unit, 20) ?? 'pcs',
        lowStockThreshold: dto.lowStockThreshold === undefined ? undefined : this.threshold(dto.lowStockThreshold) ?? null,
        isActive: dto.isActive,
      },
    });
  }

  /** Stock arriving from the customer. New items can be created on the spot by name. */
  async receive(customerId: string, dto: { receivedAt?: string; reference?: string; note?: string; lines?: ReceiveLine[] }, userId: string) {
    await this.assertCustomer(customerId);
    if (!dto.lines?.length) throw new BadRequestException('Add at least one item received');
    const occurredAt = parseOccurredAt(dto.receivedAt);
    const groupId = randomUUID();
    return this.prisma.$transaction(async (tx) => {
      const resolved: { itemId: string; quantity: number }[] = [];
      for (const line of dto.lines!) {
        const quantity = parseQuantity(line.quantity);
        let itemId = line.itemId;
        if (itemId) {
          const item = await tx.stockItem.findFirst({ where: { id: itemId, customerId } });
          if (!item) throw new BadRequestException('One of the items does not belong to this customer');
        } else {
          const name = cleanText(line.name, 120);
          if (!name) throw new BadRequestException('Choose an item or type a new item name');
          const item = await tx.stockItem.upsert({
            where: { customerId_name: { customerId, name } },
            update: { isActive: true },
            create: { customerId, name, sku: cleanText(line.sku, 60), unit: cleanText(line.unit, 20) ?? 'pcs', lowStockThreshold: this.threshold(line.lowStockThreshold) },
          });
          itemId = item.id;
        }
        resolved.push({ itemId, quantity });
      }
      for (const line of mergeLines(resolved)) {
        const item = await tx.stockItem.update({ where: { id: line.itemId }, data: { quantity: { increment: line.quantity } } });
        await tx.stockMovement.create({
          data: { itemId: line.itemId, customerId, type: 'RECEIVED', quantity: line.quantity, balanceAfter: item.quantity, occurredAt, groupId, reference: cleanText(dto.reference, 80), note: cleanText(dto.note, 500), createdById: userId },
        });
      }
      return { groupId, lines: resolved.length };
    });
  }

  /** A correction: damage, loss, found stock or a recount. The reason is required. */
  async adjust(itemId: string, dto: { delta?: number; reason?: string; occurredAt?: string }, userId: string) {
    const delta = Number(dto.delta);
    const reason = cleanText(dto.reason, 300);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1_000_000) throw new BadRequestException('Enter how many units to add or remove');
    if (!reason) throw new BadRequestException('Say why the count is changing');
    const occurredAt = parseOccurredAt(dto.occurredAt);
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.stockItem.findUnique({ where: { id: itemId } });
      if (!found) throw new NotFoundException('Item not found');
      const item = await tx.stockItem.update({ where: { id: itemId }, data: { quantity: { increment: delta } } });
      if (item.quantity < 0) throw new BadRequestException(`Only ${found.quantity} of ${found.name} in stock`);
      await tx.stockMovement.create({
        data: { itemId, customerId: found.customerId, type: 'ADJUSTMENT', quantity: delta, balanceAfter: item.quantity, occurredAt, reason, createdById: userId },
      });
      return item;
    });
  }

  async movements(customerId: string, q: { from?: string; to?: string; itemId?: string; limit?: number }) {
    const limit = Math.min(Math.max(Number(q.limit) || 100, 1), 500);
    const range = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) };
    return this.prisma.stockMovement.findMany({
      where: { customerId, ...(q.itemId ? { itemId: q.itemId } : {}), ...(Object.keys(range).length ? { occurredAt: range } : {}) },
      include: { item: { select: { name: true, unit: true } } },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
  }

  private async assertCustomer(customerId: string) {
    const c = await this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!c) throw new NotFoundException('Customer not found');
  }

  private threshold(value: unknown): number | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new BadRequestException('The low-stock level must be a whole number, 0 or more');
    return n;
  }
}
