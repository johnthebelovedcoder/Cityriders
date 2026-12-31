import { formatNaira, renderInvoicePdf } from './invoice-pdf';

const settings = { companyName: 'CityRiders', email: 'a@b.ng', phone: null, address: null, bankName: null, accountNumber: null, accountName: null, invoiceFooterNote: null };
const invoice = (lines: number) => ({
  invoiceNumber: 'INV-1', createdAt: new Date(), dueDate: new Date(), billingPeriodStart: new Date('2026-12-01T00:00:00Z'), billingPeriodEnd: new Date('2026-12-31T23:00:00Z'),
  customer: { name: 'Acme', email: 'x@y.ng', phone: '080' }, status: 'SENT', subtotal: 1500 * lines, vatRate: 0, vatAmount: 0, totalAmount: 1500 * lines,
  lineItems: Array.from({ length: lines }, (_, i) => ({ description: 'Delivery', trackingNumber: `T${i}`, quantity: 1, unitPrice: 1500, lineTotal: 1500 })),
});

describe('invoice pdf', () => {
  it('writes amounts without the naira sign the PDF fonts cannot draw', () => {
    expect(formatNaira(5000)).toBe('NGN 5,000.00');
  });
  it('renders a valid PDF', async () => {
    const pdf = await renderInvoicePdf(invoice(3), settings);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('flows long invoices onto more pages', async () => {
    const short = await renderInvoicePdf(invoice(3), settings);
    const long = await renderInvoicePdf(invoice(80), settings);
    expect((long.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(1);
    expect((short.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});
