'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';
import { btnPrimary, errMsg, inp, label, StockItem } from './shared';

/** Add a new item to a customer's list, or edit one (name, code, unit, low-stock level, active). */
export function ItemDrawer({ customerId, item, onClose, onDone }: { customerId: string; item?: StockItem; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: item?.name ?? '', sku: item?.sku ?? '', unit: item?.unit ?? 'pcs', low: item?.lowStockThreshold?.toString() ?? '', isActive: item?.isActive ?? true });
  const save = useMutation({
    mutationFn: () => {
      const body = { name: f.name, sku: f.sku, unit: f.unit, lowStockThreshold: f.low === '' ? null : Number(f.low), isActive: f.isActive };
      return item ? api.patch(`/warehouse/items/${item.id}`, body) : api.post(`/warehouse/customers/${customerId}/items`, body);
    },
    onSuccess: () => { toast.success(item ? 'Item updated' : 'Item added'); onDone(); onClose(); },
    onError: (e) => toast.error(errMsg(e, 'Could not save the item')),
  });
  return (
    <Drawer title={item ? `Edit ${item.name}` : 'Add item'} onClose={onClose} footer={<button className={`${btnPrimary} w-full`} disabled={!f.name.trim() || save.isPending} onClick={() => save.mutate()}>Save item</button>}>
      <div className="space-y-4">
        <div className="space-y-1.5"><label className={label}>Name</label><input className={inp} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="space-y-1.5"><label className={label}>Code / SKU (optional)</label><input className={inp} value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></div>
        <div className="space-y-1.5"><label className={label}>Unit</label><input className={inp} placeholder="pcs, boxes, bottles…" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></div>
        <div className="space-y-1.5"><label className={label}>Warn me when stock is at or below (optional)</label><input className={inp} type="number" min="0" value={f.low} onChange={(e) => setF({ ...f, low: e.target.value })} /></div>
        {item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Active (untick to retire an item the customer no longer stocks)</label>}
      </div>
    </Drawer>
  );
}
