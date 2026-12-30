// One branded layout for every email CityRiders sends.
// Brand: red #AE1805, yellow #FFB217, cream #EFE7DC, font Inter (falls back to Arial).

const RED = '#AE1805';
const YELLOW = '#FFB217';
const CREAM = '#EFE7DC';
const INK = '#1F1A17';
const MUTED = '#6B625B';
const FONT = "Inter, 'Segoe UI', Arial, Helvetica, sans-serif";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailOptions {
  heading: string;
  /** Trusted HTML. Escape any user-supplied text with escapeHtml() before passing it in. */
  bodyHtml: string;
  /** Labelled facts shown in a cream box, e.g. a tracking number. */
  details?: { label: string; value: string; mono?: boolean }[];
  button?: { label: string; url: string };
  /** Small grey line under the button, e.g. "This link expires in 48 hours." */
  note?: string;
}

export function brandedEmail(opts: BrandedEmailOptions): string {
  const details = (opts.details ?? [])
    .map(
      (d) => `<div style="margin:0 0 10px">
        <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:${MUTED}">${escapeHtml(d.label)}</div>
        <div style="font-size:16px;font-weight:700;color:${INK};${d.mono ? 'font-family:Consolas,Menlo,monospace;' : ''}">${escapeHtml(d.value)}</div>
      </div>`,
    )
    .join('');

  const detailsBox = details
    ? `<div style="background:${CREAM};border-left:4px solid ${YELLOW};border-radius:6px;padding:14px 16px;margin:0 0 24px">${details}</div>`
    : '';

  const button = opts.button
    ? `<p style="margin:0 0 20px"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:${YELLOW};color:${INK};text-decoration:none;font-weight:700;font-size:15px;padding:13px 26px;border-radius:8px">${escapeHtml(opts.button.label)}</a></p>`
    : '';

  const note = opts.note ? `<p style="margin:0;font-size:13px;line-height:1.5;color:${MUTED}">${opts.note}</p>` : '';

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:${CREAM};font-family:${FONT};color:${INK}">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">
    <div style="background:${RED};padding:22px 32px;border-bottom:4px solid ${YELLOW}">
      <span style="display:inline-block;background:${YELLOW};color:${INK};font-weight:800;font-size:14px;padding:6px 8px;border-radius:6px;vertical-align:middle">CR</span>
      <span style="color:#ffffff;font-weight:800;font-size:20px;letter-spacing:-0.3px;margin-left:10px;vertical-align:middle">CityRiders</span>
      <span style="color:${CREAM};font-size:11px;letter-spacing:2px;text-transform:uppercase;margin-left:8px;vertical-align:middle">Logistics</span>
    </div>
    <div style="padding:32px">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:${RED}">${escapeHtml(opts.heading)}</h1>
      <div style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${INK}">${opts.bodyHtml}</div>
      ${detailsBox}${button}${note}
    </div>
    <div style="background:${CREAM};padding:16px 32px;font-size:12px;line-height:1.5;color:${MUTED}">
      © ${new Date().getFullYear()} CityRiders Logistics · cityriders.ng<br>
      Questions? Just reply to this email.
    </div>
  </div>
</body></html>`;
}
