'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

const TYPE: Record<string, string> = { RECEIVED: 'Received by CityRiders', DISPATCHED: 'Sent out', ADJUSTMENT: 'Count correction' };

export default function PortalStockPage() {
  const { data: items = [], isLoading } = useQuery<any[]>({ queryKey: ['portal-stock'], queryFn: () => api.get('/portal/stock').then((r) => r.data) });
  const { data: moves = [] } = useQuery<any[]>({ queryKey: ['portal-stock-moves'], queryFn: () => api.get('/portal/stock/movements', { params: { limit: 100 } }).then((r) => r.data) });

  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-bold">My Stock</h1><p className="text-sm text-muted-foreground">Goods CityRiders is holding for you, and every movement in and out.</p></div>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : items.length === 0 ? (
        <p className="rounded-xl border bg-white py-12 text-center text-sm text-muted-foreground dark:bg-gray-900">No stock is being held for you yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white dark:bg-gray-900">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5">Code</th><th className="px-4 py-2.5 text-right">In stock</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id} className="border-t">
                <td className="px-4 py-2.5 font-medium">{i.name}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{i.sku ?? '-'}</td>
                <td className="px-4 py-2.5 text-right"><span className="text-base font-bold">{i.quantity}</span> <span className="text-xs text-muted-foreground">{i.unit}</span>{i.low && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Running low</span>}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}

      {moves.length > 0 && (
        <div className="space-y-2">
          <h2 className="font-semibold">Recent movements</h2>
          <div className="overflow-x-auto rounded-xl border bg-white dark:bg-gray-900">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">What</th><th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5 text-right">Qty</th><th className="px-4 py-2.5 text-right">Left</th><th className="px-4 py-2.5">Details</th></tr></thead>
              <tbody>{moves.map((m) => (
                <tr key={m.id} className="border-t">
                  <td className="whitespace-nowrap px-4 py-2.5">{new Date(m.occurredAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                  <td className="px-4 py-2.5">{TYPE[m.type]}</td>
                  <td className="px-4 py-2.5">{m.itemName}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${m.quantity < 0 ? 'text-red-700' : 'text-green-700'}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                  <td className="px-4 py-2.5 text-right">{m.balanceAfter}</td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{[m.recipientName && `To ${m.recipientName}`, m.reference && `Ref ${m.reference}`, m.reason].filter(Boolean).join(' · ')}</td>
                </tr>))}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
