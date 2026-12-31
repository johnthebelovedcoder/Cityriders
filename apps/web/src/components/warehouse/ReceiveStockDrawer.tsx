'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash01 } from '@untitled-ui/icons-react';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';
import { SelectField } from '@/components/ui/SelectField';
import { btnGhost, btnPrimary, errMsg, inp, label, nowLocal, StockItem, toIso } from './shared';

type Line = { itemId: string; name: string; quantity: string };
const NEW = '__new__';

export function ReceiveStockDrawer({ customerId, items, onClose, onDone }: { customerId: string; items: StockItem[]; onClose: () => void; onDone: () => void }) {
  const [lines, setLines] = useState<Line[]>([{ itemId: items[0]?.id ?? NEW, name: '', quantity: '' }]);
  const [receivedAt, setReceivedAt] = useState(nowLocal());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const options = [...items.filter((i) => i.isActive).map((i) => ({ value: i.id, label: i.name })), { value: NEW, label: '+ New item…' }];

  const save = useMutation({
    mutationFn: () => api.post(`/warehouse/customers/${customerId}/receive`, {
      receivedAt: toIso(receivedAt), reference: reference || undefined, note: note || undefined,
      lines: lines.map((l) => ({ ...(l.itemId === NEW ? { name: l.name } : { itemId: l.itemId }), quantity: Number(l.quantity) })),
    }),
    onSuccess: () => { toast.success('Stock recorded'); onDone(); onClose(); },
    onError: (e) => toast.error(errMsg(e, 'Could not record the stock')),
  });

  return (
    <Drawer title="Receive stock" onClose={onClose} width="lg" footer={<button className={`${btnPrimary} w-full`} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Saving…' : 'Record stock received'}</button>}>
      <div className="space-y-4">
        {lines.map((l, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex items-center justify-between"><span className={label}>Item {i + 1}</span>
              {lines.length > 1 && <button aria-label="Remove item" onClick={() => setLines((ls) => ls.filter((_, n) => n !== i))}><Trash01 className="h-4 w-4 text-muted-foreground" /></button>}</div>
            <SelectField value={l.itemId} options={options} onChange={(v) => setLine(i, { itemId: v })} aria-label="Item" />
            {l.itemId === NEW && <input className={inp} placeholder="New item name, e.g. Soap" value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} />}
            <input className={inp} type="number" inputMode="numeric" min="1" placeholder="Quantity received" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
          </div>
        ))}
        <button className={btnGhost} onClick={() => setLines((ls) => [...ls, { itemId: NEW, name: '', quantity: '' }])}><Plus className="h-4 w-4" /> Add another item</button>
        <div className="space-y-1.5"><label className={label}>Date received</label><input className={inp} type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} /></div>
        <div className="space-y-1.5"><label className={label}>Reference (optional)</label><input className={inp} placeholder="Delivery note or waybill number" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
        <div className="space-y-1.5"><label className={label}>Note (optional)</label><input className={inp} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
    </Drawer>
  );
}
