export const inp = 'flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
export const label = 'text-xs font-semibold uppercase tracking-wide';
export const btnPrimary = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60';
export const btnGhost = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60';

export type StockItem = {
  id: string; name: string; sku: string | null; unit: string; quantity: number;
  lowStockThreshold: number | null; isActive: boolean; low: boolean;
};

export type StockData = {
  customer: { id: string; name: string; email: string | null; stockReportEnabled: boolean; stockReportDay: number; stockReportLastSentAt: string | null };
  items: StockItem[];
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Value for a datetime-local input: now, in the browser's time zone. */
export function nowLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export const toIso = (local: string) => (local ? new Date(local).toISOString() : undefined);
export const errMsg = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : m ?? fallback;
};
