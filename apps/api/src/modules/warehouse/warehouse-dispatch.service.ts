import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { PackagesService } from '../packages/packages.service';
import { cleanText, describeLines, mergeLines, parseOccurredAt, parseQuantity } from './stock-rules';

export interface DispatchDto {
  dispatchedAt?: string;
  reference?: string;
  note?: string;
  recipient?: { name?: string; phone?: string; address?: string; city?: string };
  lines?: { itemId: string; quantity: number }[];
  /** When true, a normal delivery package is created so a rider takes the goods. */
  createDelivery?: boolean;
}

@Injectable()
export class WarehouseDispatchService {
  constructor(private readonly prisma: PrismaService, private readonly packages: PackagesService) {}

  /** Records goods leaving the warehouse and, optionally, books the delivery. */
  async dispatch(customerId: string, dto: DispatchDto, userId: string) {
    const recipientName = cleanText(dto.recipient?.name, 120);
    if (!recipientName) throw new BadRequestException('Say who the goods are going to');
    if (!dto.lines?.length) throw new BadRequestException('Add at least one item to send');
    const address = cleanText(dto.recipient?.address, 250);
    const city = cleanText(dto.recipient?.city, 80);
    const phone = cleanText(dto.recipient?.phone, 30);
    if (dto.createDelivery && (!address || !city || !phone)) {
      throw new BadRequestException('A delivery needs the recipient phone, address and city');
    }
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!customer) throw new NotFoundException('Customer not found');

    const lines = mergeLines(dto.lines.map((l) => ({ itemId: l.itemId, quantity: parseQuantity(l.quantity) })));
    const occurredAt = parseOccurredAt(dto.dispatchedAt);
    const groupId = randomUUID();

    const described = await this.prisma.$transaction(async (tx) => {
      const names: { name: string; quantity: number }[] = [];
      for (const line of lines) {
        const before = await tx.stockItem.findFirst({ where: { id: line.itemId, customerId } });
        if (!before) throw new BadRequestException('One of the items does not belong to this customer');
        const item = await tx.stockItem.update({ where: { id: line.itemId }, data: { quantity: { decrement: line.quantity } } });
        if (item.quantity < 0) throw new BadRequestException(`Only ${before.quantity} ${before.unit} of ${before.name} in stock, you tried to send ${line.quantity}`);
        await tx.stockMovement.create({
          data: {
            itemId: line.itemId, customerId, type: 'DISPATCHED', quantity: -line.quantity, balanceAfter: item.quantity, occurredAt, groupId,
            recipientName, recipientPhone: phone, recipientAddress: address ? `${address}${city ? `, ${city}` : ''}` : undefined,
            reference: cleanText(dto.reference, 80), note: cleanText(dto.note, 500), createdById: userId,
          },
        });
        names.push({ name: before.name, quantity: line.quantity });
      }
      return describeLines(names);
    });

    if (!dto.createDelivery) return { groupId, summary: described, package: null };

    try {
      const settings = await this.prisma.systemSettings.findUnique({ where: { id: 'default' }, select: { address: true } });
      const recipient = await this.prisma.recipient.create({
        data: { name: recipientName, phone: phone!, deliveryAddress: `${address}, ${city}`, deliveryNotes: cleanText(dto.note, 500) },
      });
      const pkg = await this.packages.create(
        {
          description: described, senderId: customerId, recipientId: recipient.id, orderReference: cleanText(dto.reference, 80),
          originAddress: { street: settings?.address ?? 'CityRiders warehouse', city: 'Lagos', country: 'Nigeria' },
          destinationAddress: { street: address, city, country: 'Nigeria' },
        },
        userId,
      );
      await this.prisma.stockMovement.updateMany({ where: { groupId }, data: { packageId: pkg.id } });
      return { groupId, summary: described, package: { id: pkg.id, trackingNumber: pkg.trackingNumber } };
    } catch (err) {
      await this.undo(groupId);
      throw err;
    }
  }

  /** Puts the stock back when the delivery could not be booked, so counts stay true. */
  private async undo(groupId: string) {
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.stockMovement.findMany({ where: { groupId } });
      for (const m of moved) await tx.stockItem.update({ where: { id: m.itemId }, data: { quantity: { increment: -m.quantity } } });
      await tx.stockMovement.deleteMany({ where: { groupId } });
    });
  }
}
