'use client';

import { Edit02 } from '@untitled-ui/icons-react';
import { btnGhost, StockItem } from './shared';

export function StockTable({ items, canWrite, onEdit, onAdjust }: { items: StockItem[]; canWrite: boolean; onEdit: (i: StockItem) => void; onAdjust: (i: StockItem) => void }) {
  if (!items.length) return <p className="rounded-xl border bg-white py-12 text-center text-sm text-muted-foreground dark:bg-gray-900">No items yet. Use "Receive stock" when the customer's goods arrive.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border bg-white dark:bg-gray-900">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr><th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5">Code</th><th className="px-4 py-2.5 text-right">In stock</th><th className="px-4 py-2.5 text-right">Warn at</th>{canWrite && <th className="px-4 py-2.5" />}</tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className={`border-t ${i.isActive ? '' : 'opacity-50'}`}>
              <td className="px-4 py-2.5 font-medium">{i.name}{!i.isActive && <span className="ml-2 text-xs text-muted-foreground">(retired)</span>}</td>
              <td className="px-4 py-2.5 text-muted-foreground">{i.sku ?? '-'}</td>
              <td className="px-4 py-2.5 text-right"><span className="text-base font-bold">{i.quantity}</span> <span className="text-xs text-muted-foreground">{i.unit}</span>{i.low && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Low</span>}</td>
              <td className="px-4 py-2.5 text-right text-muted-foreground">{i.lowStockThreshold ?? '-'}</td>
              {canWrite && <td className="space-x-2 whitespace-nowrap px-4 py-2.5 text-right"><button className={btnGhost} onClick={() => onAdjust(i)}>Correct count</button><button className={btnGhost} aria-label={`Edit ${i.name}`} onClick={() => onEdit(i)}><Edit02 className="h-4 w-4" /></button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
