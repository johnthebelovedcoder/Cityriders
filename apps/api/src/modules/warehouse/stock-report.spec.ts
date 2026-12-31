import { buildStockReport, ReportMovement } from './stock-report';
import { defaultReportPeriod, mergeLines, parseOccurredAt, parseQuantity, describeLines } from './stock-rules';

const d = (s: string) => new Date(s);
const soap = { id: 'soap', name: 'Soap', unit: 'pcs', quantity: 98, lowStockThreshold: null };
const perfume = { id: 'perfume', name: 'Perfume', unit: 'pcs', quantity: 97, lowStockThreshold: 100 };
const mv = (o: Partial<ReportMovement> & Pick<ReportMovement, 'itemId' | 'type' | 'quantity' | 'occurredAt'>): ReportMovement =>
  ({ groupId: null, recipientName: null, reference: null, reason: null, ...o });

describe('buildStockReport', () => {
  const movements = [
    mv({ itemId: 'soap', type: 'RECEIVED', quantity: 100, occurredAt: d('2026-12-01') }),
    mv({ itemId: 'perfume', type: 'RECEIVED', quantity: 100, occurredAt: d('2026-12-01') }),
    mv({ itemId: 'soap', type: 'DISPATCHED', quantity: -2, occurredAt: d('2026-12-29'), groupId: 'g1', recipientName: 'Ada' }),
    mv({ itemId: 'perfume', type: 'DISPATCHED', quantity: -3, occurredAt: d('2026-12-29'), groupId: 'g1', recipientName: 'Ada' }),
  ];
  const report = buildStockReport([soap, perfume], movements, d('2026-12-25'), d('2026-12-31'));

  it('works out opening, sent and closing for each item', () => {
    expect(report.lines.find((l) => l.name === 'Soap')).toMatchObject({ opening: 100, received: 0, sent: 2, closing: 98 });
    expect(report.lines.find((l) => l.name === 'Perfume')).toMatchObject({ opening: 100, sent: 3, closing: 97, low: true });
  });
  it('groups one dispatch of several items into one line', () => {
    expect(report.dispatches).toHaveLength(1);
    expect(report.dispatches[0]).toMatchObject({ recipientName: 'Ada', items: [{ name: 'Soap', quantity: 2 }, { name: 'Perfume', quantity: 3 }] });
  });
  it('lists items at or under their low-stock level', () => {
    expect(report.lowStock).toEqual([{ name: 'Perfume', unit: 'pcs', quantity: 97, threshold: 100 }]);
  });
  it('ignores movements after the period ends', () => {
    const later = [...movements, mv({ itemId: 'soap', type: 'DISPATCHED', quantity: -50, occurredAt: d('2027-01-05') })];
    expect(buildStockReport([soap], later, d('2026-12-25'), d('2026-12-31')).lines[0]!.closing).toBe(98);
  });
});

describe('stock rules', () => {
  it('accepts whole positive quantities only', () => {
    expect(parseQuantity('5')).toBe(5);
    for (const bad of [0, -1, 2.5, 'x', 2_000_000]) expect(() => parseQuantity(bad)).toThrow();
  });
  it('allows back-dating but not the future', () => {
    const now = new Date('2026-12-31T10:00:00Z');
    expect(parseOccurredAt('2026-12-01', now).toISOString()).toContain('2026-12-01');
    expect(() => parseOccurredAt('2027-02-01', now)).toThrow();
    expect(() => parseOccurredAt('nonsense', now)).toThrow();
    expect(parseOccurredAt(undefined, now)).toBe(now);
  });
  it('merges repeated items and describes the order', () => {
    expect(mergeLines([{ itemId: 'a', quantity: 2 }, { itemId: 'a', quantity: 3 }])).toEqual([{ itemId: 'a', quantity: 5 }]);
    expect(describeLines([{ name: 'Soap', quantity: 2 }, { name: 'Perfume', quantity: 3 }])).toBe('2 x Soap, 3 x Perfume');
  });
  it('defaults the report to the last seven days', () => {
    const { from, to } = defaultReportPeriod(new Date('2026-12-31T00:00:00Z'));
    expect(to.getTime() - from.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
