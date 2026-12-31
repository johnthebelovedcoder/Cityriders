import { brandedEmail, escapeHtml } from '../notifications/email-layout';
import type { StockReport } from './stock-report';

const cell = 'padding:8px 6px;border-bottom:1px solid #EFE7DC;font-size:13px;';
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' });

/** The weekly stock report email, in the CityRiders layout. */
export function renderStockReportEmail(customerName: string, report: StockReport, portalUrl?: string) {
  const head = ['Item', 'Start', 'In', 'Out', 'Adj.', 'Now']
    .map((h, i) => `<th style="${cell}text-align:${i ? 'right' : 'left'};color:#6B625B;font-weight:600">${h}</th>`).join('');
  const rows = report.lines.map((l) => `<tr>
      <td style="${cell}font-weight:600">${escapeHtml(l.name)}${l.low ? ' <span style="color:#AE1805">(low)</span>' : ''}</td>
      <td style="${cell}text-align:right">${l.opening}</td><td style="${cell}text-align:right">${l.received}</td>
      <td style="${cell}text-align:right">${l.sent}</td><td style="${cell}text-align:right">${l.adjusted}</td>
      <td style="${cell}text-align:right;font-weight:700">${l.closing}</td></tr>`).join('');

  const sent = report.dispatches.length
    ? `<p style="margin:22px 0 6px;font-weight:700">Sent out this period</p><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7">${report.dispatches
        .map((d) => `<li>${day(d.date)} &mdash; to ${escapeHtml(d.recipientName)}: ${d.items.map((i) => `${i.quantity} x ${escapeHtml(i.name)}`).join(', ')}</li>`)
        .join('')}</ul>`
    : '<p style="margin:22px 0 0;font-size:13px">Nothing was sent out this period.</p>';

  const low = report.lowStock.length
    ? `<p style="margin:22px 0 0;font-size:13px;color:#AE1805"><strong>Running low:</strong> ${report.lowStock.map((i) => `${escapeHtml(i.name)} (${i.quantity} left)`).join(', ')}</p>`
    : '';

  const bodyHtml = `<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Hello ${escapeHtml(customerName)}, here is the stock CityRiders is holding for you.</p>
    <table style="width:100%;border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td style="${cell}" colspan="6">No items on record yet.</td></tr>`}</tbody></table>${sent}${low}`;

  return {
    subject: `Your stock report: ${day(report.from)} to ${day(report.to)}`,
    html: brandedEmail({
      heading: 'Your weekly stock report',
      bodyHtml,
      details: [{ label: 'Period', value: `${day(report.from)} to ${day(report.to)}` }],
      ...(portalUrl ? { button: { label: 'See live stock', url: portalUrl } } : {}),
      note: 'Questions about a count? Reply to this email or contact CityRiders.',
    }),
  };
}
