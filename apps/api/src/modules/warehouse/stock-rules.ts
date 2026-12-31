import { BadRequestException } from '@nestjs/common';

const MAX_QUANTITY = 1_000_000;

/** A whole, positive number of units. */
export function parseQuantity(value: unknown, label = 'Quantity'): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_QUANTITY) {
    throw new BadRequestException(`${label} must be a whole number between 1 and ${MAX_QUANTITY.toLocaleString('en-NG')}`);
  }
  return n;
}

/** The date a movement happened: defaults to now, may be back-dated, never more than a day ahead. */
export function parseOccurredAt(value: unknown, now = new Date()): Date {
  if (value === undefined || value === null || value === '') return now;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new BadRequestException('The date is not valid');
  if (d.getTime() > now.getTime() + 24 * 60 * 60 * 1000) throw new BadRequestException('The date cannot be in the future');
  return d;
}

/** Adds up repeated lines for the same item so each item is touched once. */
export function mergeLines<T extends { itemId: string; quantity: number }>(lines: T[]): T[] {
  const merged = new Map<string, T>();
  for (const line of lines) {
    const existing = merged.get(line.itemId);
    if (existing) existing.quantity += line.quantity;
    else merged.set(line.itemId, { ...line });
  }
  return [...merged.values()];
}

/** "2 x Soap, 3 x Perfume" */
export function describeLines(lines: { name: string; quantity: number }[]): string {
  return lines.map((l) => `${l.quantity} x ${l.name}`).join(', ');
}

/** The default report window: the last seven days up to now. */
export function defaultReportPeriod(now = new Date()): { from: Date; to: Date } {
  return { from: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), to: now };
}

export function cleanText(value: unknown, max = 200): string | undefined {
  const s = typeof value === 'string' ? value.trim() : '';
  return s ? s.slice(0, max) : undefined;
}
