'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

const TYPE: Record<string, { text: string; cls: string }> = {
  RECEIVED: { text: 'Received', cls: 'bg-green-100 text-green-800' },
  DISPATCHED: { text: 'Sent out', cls: 'bg-blue-100 text-blue-800' },
  ADJUSTMENT: { text: 'Correction', cls: 'bg-amber-100 text-amber-800' },
};

export function MovementsList({ customerId, refreshKey }: { customerId: string; refreshKey: number }) {
  const { data = [], isLoading } = useQuery<any[]>({
    queryKey: ['warehouse-movements', customerId, refreshKey],
    queryFn: () => api.get(`/warehouse/customers/${customerId}/movements`, { params: { limit: 200 } }).then((r) => r.data),
  });
  if (isLoading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>;
  if (!data.length) return <p className="py-10 text-center text-sm text-muted-foreground">Nothing recorded yet.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border bg-white dark:bg-gray-900">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">What</th><th className="px-4 py-2.5">Item</th><th className="px-4 py-2.5 text-right">Qty</th><th className="px-4 py-2.5 text-right">Left</th><th className="px-4 py-2.5">Details</th></tr>
        </thead>
        <tbody>
          {data.map((m) => (
            <tr key={m.id} className="border-t">
              <td className="whitespace-nowrap px-4 py-2.5">{new Date(m.occurredAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
              <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TYPE[m.type]?.cls}`}>{TYPE[m.type]?.text}</span></td>
              <td className="px-4 py-2.5">{m.item.name}</td>
              <td className={`px-4 py-2.5 text-right font-semibold ${m.quantity < 0 ? 'text-red-700' : 'text-green-700'}`}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
              <td className="px-4 py-2.5 text-right">{m.balanceAfter}</td>
              <td className="px-4 py-2.5 text-xs text-muted-foreground">{[m.recipientName && `To ${m.recipientName}`, m.reference && `Ref ${m.reference}`, m.reason, m.note].filter(Boolean).join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
