'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';
import { SelectField } from '@/components/ui/SelectField';
import { btnPrimary, errMsg, inp, label, StockItem } from './shared';

const KINDS = [
  { value: 'DAMAGED', label: 'Damaged (remove)' },
  { value: 'LOST', label: 'Lost or missing (remove)' },
  { value: 'FOUND', label: 'Found extra (add)' },
  { value: 'RECOUNT', label: 'Recount: I counted this many' },
];

const KIND_NAME: Record<string, string> = { DAMAGED: 'Damaged', LOST: 'Lost', FOUND: 'Found', RECOUNT: 'Recount' };

export function AdjustStockDrawer({ item, onClose, onDone }: { item: StockItem; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState('RECOUNT');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const n = Number(qty);
  const delta = kind === 'RECOUNT' ? n - item.quantity : kind === 'FOUND' ? n : -n;
  const valid = qty !== '' && Number.isInteger(n) && n >= 0 && delta !== 0;

  const save = useMutation({
    mutationFn: () => api.post(`/warehouse/items/${item.id}/adjust`, { delta, reason: `${KIND_NAME[kind]}: ${reason.trim()}` }),
    onSuccess: () => { toast.success('Count updated'); onDone(); onClose(); },
    onError: (e) => toast.error(errMsg(e, 'Could not update the count')),
  });

  return (
    <Drawer title={`Correct ${item.name}`} onClose={onClose} footer={<button className={`${btnPrimary} w-full`} disabled={!valid || !reason.trim() || save.isPending} onClick={() => save.mutate()}>Save correction</button>}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Currently <strong>{item.quantity} {item.unit}</strong> on record.</p>
        <SelectField value={kind} options={KINDS} onChange={setKind} aria-label="Kind of correction" />
        <div className="space-y-1.5"><label className={label}>{kind === 'RECOUNT' ? 'Counted on the shelf' : 'How many'}</label>
          <input className={inp} type="number" inputMode="numeric" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></div>
        {valid && <p className="rounded-lg bg-muted p-3 text-sm">The count changes by <strong>{delta > 0 ? `+${delta}` : delta}</strong>, to <strong>{item.quantity + delta}</strong>.</p>}
        <div className="space-y-1.5"><label className={label}>Reason (required)</label><input className={inp} placeholder="e.g. Bottles broken in storage" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      </div>
    </Drawer>
  );
}
