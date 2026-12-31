jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined, CronExpression: { EVERY_DAY_AT_MIDNIGHT: '0 0 * * *' } }));
import { NotFoundException } from '@nestjs/common';
import { PortalService } from './portal.service';

function build(invoice: any) {
  const prisma: any = {
    $queryRaw: jest.fn().mockResolvedValue([{ customerId: 'c1' }]),
    customer: { findUnique: jest.fn().mockResolvedValue({ id: 'c1' }) },
    invoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
  };
  const invoices: any = { generatePdf: jest.fn().mockResolvedValue(Buffer.from('%PDF-')) };
  return { service: new PortalService(prisma, {} as any, {} as any, {} as any, invoices), prisma, invoices };
}

describe('PortalService customer invoices', () => {
  const invoice = {
    id: 'i1', invoiceNumber: 'INV-1', status: 'SENT', totalAmount: 5000, notes: 'internal', createdById: 'staff-1', lineItems: [],
    payments: [{ id: 'p1', amount: 2000, method: 'CASH', reference: 'R1', recordedAt: new Date(), notes: 'internal', recordedById: 'staff-1' }],
  };

  it('looks only at this customer\'s invoices and never drafts', async () => {
    const { service, prisma } = build(invoice);
    await service.getInvoice('u1', 'i1');
    expect(prisma.invoice.findFirst.mock.calls[0][0].where).toEqual({ id: 'i1', customerId: 'c1', status: { not: 'DRAFT' } });
  });

  it('hides staff-only details', async () => {
    const { service } = build(invoice);
    const result: any = await service.getInvoice('u1', 'i1');
    expect(result.notes).toBeUndefined();
    expect(result.createdById).toBeUndefined();
    expect(result.payments[0]).toEqual({ id: 'p1', amount: 2000, method: 'CASH', reference: 'R1', recordedAt: expect.any(Date) });
  });

  it('says not found for an invoice that is not theirs', async () => {
    const { service, invoices } = build(null);
    await expect(service.getInvoice('u1', 'other')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getInvoicePdf('u1', 'other')).rejects.toBeInstanceOf(NotFoundException);
    expect(invoices.generatePdf).not.toHaveBeenCalled();
  });

  it('returns the PDF for their own invoice', async () => {
    const { service } = build(invoice);
    const pdf = await service.getInvoicePdf('u1', 'i1');
    expect(pdf.invoiceNumber).toBe('INV-1');
    expect(pdf.buffer.toString()).toBe('%PDF-');
  });
});
