import { parseCashAmount } from './cash-amount';

describe('parseCashAmount', () => {
  it('treats blank values as no amount', () => {
    expect(parseCashAmount(undefined, 'Cash')).toBeUndefined();
    expect(parseCashAmount(null, 'Cash')).toBeUndefined();
    expect(parseCashAmount('', 'Cash')).toBeUndefined();
  });
  it('accepts numbers and numeric strings, rounded to kobo', () => {
    expect(parseCashAmount('2500', 'Cash')).toBe(2500);
    expect(parseCashAmount(10.456, 'Cash')).toBe(10.46);
    expect(parseCashAmount(0, 'Cash')).toBe(0);
  });
  it('rejects negative, huge and non-numeric values', () => {
    expect(() => parseCashAmount(-5, 'Cash')).toThrow();
    expect(() => parseCashAmount(99_999_999, 'Cash')).toThrow();
    expect(() => parseCashAmount('abc', 'Cash')).toThrow();
  });
});
