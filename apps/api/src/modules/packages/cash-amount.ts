import { BadRequestException } from '@nestjs/common';

const MAX_CASH_AMOUNT = 10_000_000;

/** Reads an optional naira amount from a request: undefined when blank, otherwise a validated number. */
export function parseCashAmount(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_CASH_AMOUNT) {
    throw new BadRequestException(`${label} must be an amount between 0 and ${MAX_CASH_AMOUNT.toLocaleString('en-NG')}`);
  }
  return Math.round(amount * 100) / 100;
}
