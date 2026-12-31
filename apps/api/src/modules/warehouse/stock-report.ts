export interface ReportItem { id: string; name: string; unit: string; quantity: number; lowStockThreshold: number | null }
export interface ReportMovement {
  itemId: string; type: 'RECEIVED' | 'DISPATCHED' | 'ADJUSTMENT'; quantity: number; occurredAt: Date;
  groupId: string | null; recipientName: string | null; reference: string | null; reason: string | null;
}
export interface StockReport {
  from: Date;
  to: Date;
  lines: { itemId: string; name: string; unit: string; opening: number; received: number; sent: number; adjusted: number; closing: number; low: boolean }[];
  dispatches: { date: Date; recipientName: string; reference: string | null; items: { name: string; quantity: number }[] }[];
  lowStock: { name: string; unit: string; quantity: number; threshold: number }[];
}

/** Works out opening, received, sent and closing stock for each item over a period. */
export function buildStockReport(items: ReportItem[], movements: ReportMovement[], from: Date, to: Date): StockReport {
  const names = new Map(items.map((i) => [i.id, i.name]));
  const lines = items.map((item) => {
    const own = movements.filter((m) => m.itemId === item.id && m.occurredAt <= to);
    const before = own.filter((m) => m.occurredAt < from).reduce((s, m) => s + m.quantity, 0);
    const inPeriod = own.filter((m) => m.occurredAt >= from);
    const received = inPeriod.filter((m) => m.type === 'RECEIVED').reduce((s, m) => s + m.quantity, 0);
    const sent = -inPeriod.filter((m) => m.type === 'DISPATCHED').reduce((s, m) => s + m.quantity, 0);
    const adjusted = inPeriod.filter((m) => m.type === 'ADJUSTMENT').reduce((s, m) => s + m.quantity, 0);
    const closing = before + received - sent + adjusted;
    const low = item.lowStockThreshold != null && closing <= item.lowStockThreshold;
    return { itemId: item.id, name: item.name, unit: item.unit, opening: before, received, sent, adjusted, closing, low };
  });

  const groups = new Map<string, ReportMovement[]>();
  for (const m of movements) {
    if (m.type !== 'DISPATCHED' || m.occurredAt < from || m.occurredAt > to) continue;
    const key = m.groupId ?? `${m.occurredAt.toISOString()}|${m.recipientName}|${m.itemId}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const dispatches = [...groups.values()]
    .map((g) => ({
      date: g[0]!.occurredAt,
      recipientName: g[0]!.recipientName ?? 'Not recorded',
      reference: g[0]!.reference,
      items: g.map((m) => ({ name: names.get(m.itemId) ?? 'Item', quantity: -m.quantity })),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const lowStock = items
    .filter((i) => i.lowStockThreshold != null && i.quantity <= i.lowStockThreshold)
    .map((i) => ({ name: i.name, unit: i.unit, quantity: i.quantity, threshold: i.lowStockThreshold as number }));

  return { from, to, lines, dispatches, lowStock };
}
