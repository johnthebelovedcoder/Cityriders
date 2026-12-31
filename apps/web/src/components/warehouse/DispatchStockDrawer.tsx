'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash01 } from '@untitled-ui/icons-react';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';
import { SelectField } from '@/components/ui/SelectField';
import { btnGhost, btnPrimary, errMsg, inp, label, nowLocal, StockItem, toIso } from './shared';

type Line = { itemId: string; quantity: string };

export function DispatchStockDrawer({ customerId, items, onClose, onDone }: { customerId: string; items: StockItem[]; onClose: () => void; onDone: () => void }) {
  const active = items.filter((i) => i.isActive);
  const [lines, setLines] = useState<Line[]>([{ itemId: active[0]?.id ?? '', quantity: '' }]);
  const [r, setR] = useState({ name: '', phone: '', address: '', city: '' });
  const [createDelivery, setCreateDelivery] = useState(true);
  const [dispatchedAt, setDispatchedAt] = useState(nowLocal());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const options = active.map((i) => ({ value: i.id, label: `${i.name} (${i.quantity} in stock)` }));

  const save = useMutation({
    mutationFn: () => api.post(`/warehouse/customers/${customerId}/dispatch`, {
      dispatchedAt: toIso(dispatchedAt), reference: reference || undefined, note: note || undefined, createDelivery,
      recipient: { name: r.name, phone: r.phone, address: r.address, city: r.city },
      lines: lines.map((l) => ({ itemId: l.itemId, quantity: Number(l.quantity) })),
    }).then((res) => res.data),
    onSuccess: (d) => { toast.success(d.package ? `Sent. Delivery ${d.package.trackingNumber} created` : 'Dispatch recorded'); onDone(); onClose(); },
    onError: (e) => toast.error(errMsg(e, 'Could not record the dispatch')),
  });

  return (
    <Drawer title="Send stock out" onClose={onClose} width="lg" footer={<button className={`${btnPrimary} w-full`} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : createDelivery ? 'Record dispatch and book delivery' : 'Record dispatch'}</button>}>
      <div className="space-y-4">
        {lines.map((l, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between"><span className={label}>Item {i + 1}</span>
              {lines.length > 1 && <button aria-label="Remove item" onClick={() => setLines((ls) => ls.filter((_, n) => n !== i))}><Trash01 className="h-4 w-4 text-muted-foreground" /></button>}</div>
            <SelectField value={l.itemId} options={options} onChange={(v) => setLine(i, { itemId: v })} placeholder="Choose item" aria-label="Item" />
            <input className={inp} type="number" inputMode="numeric" min="1" placeholder="Quantity to send" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
          </div>
        ))}
        <button className={btnGhost} onClick={() => setLines((ls) => [...ls, { itemId: active[0]?.id ?? '', quantity: '' }])}><Plus className="h-4 w-4" /> Add another item</button>

        <p className={label}>Who is it going to</p>
        <input className={inp} placeholder="Recipient name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
        <input className={inp} inputMode="tel" placeholder="Phone" value={r.phone} onChange={(e) => setR({ ...r, phone: e.target.value })} />
        <input className={inp} placeholder="Address" value={r.address} onChange={(e) => setR({ ...r, address: e.target.value })} />
        <input className={inp} placeholder="City" value={r.city} onChange={(e) => setR({ ...r, city: e.target.value })} />

        <label className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={createDelivery} onChange={(e) => setCreateDelivery(e.target.checked)} />
          <span><strong>Book a delivery for a rider.</strong> Untick if the buyer collects it, or it is sent another way. Phone, address and city are then optional.</span>
        </label>

        <div className="space-y-1.5"><label className={label}>Date sent</label><input className={inp} type="datetime-local" value={dispatchedAt} onChange={(e) => setDispatchedAt(e.target.value)} /></div>
        <div className="space-y-1.5"><label className={label}>Customer's order number (optional)</label><input className={inp} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
        <div className="space-y-1.5"><label className={label}>Note (optional)</label><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
    </Drawer>
  );
}
