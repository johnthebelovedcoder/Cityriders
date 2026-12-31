// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');

const RED = '#AE1805';
const YELLOW = '#FFB217';
const INK = '#1f1a17';
const MUTED = '#6b6259';
const RULE = '#EFE7DC';

export interface InvoicePdfSettings {
  companyName: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
  invoiceFooterNote: string | null;
}

/** The built-in PDF fonts have no naira sign, so amounts are written as "NGN 5,000.00". */
export function formatNaira(value: unknown): string {
  return `NGN ${Number(value).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const day = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Draws a CityRiders-branded invoice and resolves with the PDF bytes. */
export function renderInvoicePdf(invoice: any, settings: InvoicePdfSettings): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Brand band with the monogram
    doc.rect(0, 0, 595.28, 92).fill(RED);
    doc.rect(50, 24, 44, 44).fill(YELLOW);
    doc.font('Helvetica-Bold').fontSize(20).fillColor(RED).text('CR', 50, 38, { width: 44, align: 'center' });
    doc.fillColor('#ffffff').fontSize(20).text(settings.companyName, 106, 28);
    doc.font('Helvetica').fontSize(9).fillColor('#ffffff');
    const contact = [settings.email, settings.phone].filter(Boolean).join('  |  ');
    if (contact) doc.text(contact, 106, 54);
    if (settings.address) doc.text(settings.address, 106, 67, { width: 280 });
    doc.font('Helvetica-Bold').fontSize(26).fillColor('#ffffff').text('INVOICE', 380, 30, { width: 165, align: 'right' });
    doc.rect(0, 92, 595.28, 4).fill(YELLOW);

    // Invoice facts and customer
    doc.font('Helvetica').fontSize(10).fillColor(INK)
      .text(`Invoice #: ${invoice.invoiceNumber}`, 350, 112, { width: 195, align: 'right' })
      .text(`Date: ${day(invoice.createdAt)}`, 350, 127, { width: 195, align: 'right' })
      .text(`Due: ${day(invoice.dueDate)}`, 350, 142, { width: 195, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(9).fillColor(RED).text('BILL TO', 50, 112);
    doc.fontSize(12).fillColor(INK).text(invoice.customer.name, 50, 127);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    if (invoice.customer.email) doc.text(invoice.customer.email, 50, 143);
    if (invoice.customer.phone) doc.text(invoice.customer.phone, 50, 155);
    doc.text(`Billing period: ${day(invoice.billingPeriodStart)} - ${day(invoice.billingPeriodEnd)}`, 50, 175);

    // Line items
    const header = (top: number) => {
      doc.rect(50, top, 495, 20).fill(RULE);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK)
        .text('Description', 55, top + 6)
        .text('Tracking #', 240, top + 6)
        .text('Qty', 340, top + 6, { width: 30, align: 'center' })
        .text('Unit price', 375, top + 6, { width: 80, align: 'right' })
        .text('Total', 460, top + 6, { width: 80, align: 'right' });
      return top + 26;
    };
    let y = header(200);
    doc.font('Helvetica').fillColor(INK);
    for (const item of invoice.lineItems) {
      if (y > 700) {
        doc.addPage();
        y = header(50);
        doc.font('Helvetica').fillColor(INK);
      }
      doc.fontSize(9)
        .text(item.description, 55, y, { width: 180 })
        .text(item.trackingNumber ?? '-', 240, y, { width: 95 })
        .text(String(item.quantity), 340, y, { width: 30, align: 'center' })
        .text(formatNaira(item.unitPrice), 375, y, { width: 80, align: 'right' })
        .text(formatNaira(item.lineTotal), 460, y, { width: 80, align: 'right' });
      y += 18;
      doc.moveTo(50, y - 3).lineTo(545, y - 3).lineWidth(0.5).strokeColor(RULE).stroke();
    }

    // Totals
    if (y > 640) { doc.addPage(); y = 50; }
    y += 10;
    doc.font('Helvetica').fontSize(9).fillColor(INK)
      .text('Subtotal', 330, y, { width: 125, align: 'right' })
      .text(formatNaira(invoice.subtotal), 460, y, { width: 80, align: 'right' });
    y += 16;
    doc.text(`VAT (${(Number(invoice.vatRate) * 100).toFixed(1)}%)`, 330, y, { width: 125, align: 'right' })
      .text(formatNaira(invoice.vatAmount), 460, y, { width: 80, align: 'right' });
    y += 18;
    doc.rect(330, y - 4, 215, 24).fill(YELLOW);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK)
      .text('TOTAL DUE', 335, y + 3, { width: 120, align: 'right' })
      .text(formatNaira(invoice.totalAmount), 460, y + 3, { width: 80, align: 'right' });

    // Footer
    const payInfo = settings.bankName && settings.accountNumber
      ? `Payment instructions: ${settings.bankName} ${settings.accountNumber}${settings.accountName ? ` - ${settings.accountName}` : ''}`
      : 'Payment instructions: contact CityRiders to confirm bank transfer details.';
    doc.rect(50, 712, 495, 1).fill(RED);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED)
      .text(payInfo, 50, 720, { width: 495 })
      .text(`Status: ${invoice.status}`, 50, 734);
    if (settings.invoiceFooterNote) doc.text(settings.invoiceFooterNote, 50, 748, { width: 495 });

    doc.end();
  });
}
