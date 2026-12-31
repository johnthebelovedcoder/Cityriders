'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from '@untitled-ui/icons-react';
import { api } from '@/lib/api';
import { useAuth } from '@/context/auth-context';
import { SelectField } from '@/components/ui/SelectField';
import { AdjustStockDrawer } from '@/components/warehouse/AdjustStockDrawer';
import { DispatchStockDrawer } from '@/components/warehouse/DispatchStockDrawer';
import { ItemDrawer } from '@/components/warehouse/ItemDrawer';
import { MovementsList } from '@/components/warehouse/MovementsList';
import { ReceiveStockDrawer } from '@/components/warehouse/ReceiveStockDrawer';
import { ReportPanel } from '@/components/warehouse/ReportPanel';
import { StockTable } from '@/components/warehouse/StockTable';
import { btnGhost, btnPrimary, StockData, StockItem } from '@/components/warehouse/shared';

const WRITERS = ['ADMINISTRATOR', 'MANAGER', 'DISPATCHER'];
const MANAGERS = ['ADMINISTRATOR', 'MANAGER'];
const TABS = [{ id: 'stock', label: 'Stock' }, { id: 'history', label: 'History' }, { id: 'report', label: 'Weekly report' }] as const;

export default function WarehousePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const canWrite = WRITERS.includes(user?.role ?? '');
  const [customerId, setCustomerId] = useState('');
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('stock');
  const [drawer, setDrawer] = useState<'receive' | 'dispatch' | 'item' | null>(null);
  const [editItem, setEditItem] = useState<StockItem | undefined>();
  const [adjustItem, setAdjustItem] = useState<StockItem | null>(null);
  const [refresh, setRefresh] = useState(0);

  const { data: customers = [] } = useQuery<any[]>({ queryKey: ['customers-all'], queryFn: () => api.get('/customers').then((r) => r.data) });
  const { data: overview = [] } = useQuery<any[]>({ queryKey: ['warehouse-overview'], queryFn: () => api.get('/warehouse/overview').then((r) => r.data) });
  const { data, isLoading } = useQuery<StockData>({
    queryKey: ['warehouse-stock', customerId], enabled: !!customerId,
    queryFn: () => api.get(`/warehouse/customers/${customerId}/stock`).then((r) => r.data),
  });
  const done = () => { qc.invalidateQueries({ queryKey: ['warehouse-stock', customerId] }); qc.invalidateQueries({ queryKey: ['warehouse-overview'] }); setRefresh((n) => n + 1); };

  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-bold">Warehouse</h1><p className="text-sm text-muted-foreground">Stock CityRiders holds for customers: what came in, what went out, and what is left.</p></div>

      <div className="max-w-md"><SelectField value={customerId} onChange={(v) => { setCustomerId(v); setTab('stock'); }} placeholder="Choose a customer…" aria-label="Customer"
        options={customers.filter((c) => c.status !== 'ARCHIVED').map((c) => ({ value: c.id, label: c.name }))} /></div>

      {!customerId && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Customers with stock</p>
          {overview.length === 0 ? <p className="text-sm text-muted-foreground">No customer has stock in the warehouse yet. Pick a customer above and choose "Receive stock" to start.</p> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {overview.map((o) => (
                <button key={o.customerId} onClick={() => setCustomerId(o.customerId)} className="rounded-xl border bg-white p-4 text-left hover:border-primary dark:bg-gray-900">
                  <p className="font-semibold">{o.name}</p>
                  <p className="text-sm text-muted-foreground">{o.itemCount} items · {o.totalUnits} units{o.lowStockCount > 0 && <span className="ml-2 font-medium text-red-700">{o.lowStockCount} low</span>}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {customerId && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {TABS.map((t) => <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === t.id ? 'bg-white shadow-sm dark:bg-gray-800' : 'text-muted-foreground'}`}>{t.label}</button>)}
            </div>
            {canWrite && data && (
              <div className="ml-auto flex flex-wrap gap-2">
                <button className={btnGhost} onClick={() => { setEditItem(undefined); setDrawer('item'); }}><Plus className="h-4 w-4" /> Add item</button>
                <button className={btnPrimary} onClick={() => setDrawer('receive')}>Receive stock</button>
                <button className={btnPrimary} disabled={!data.items.some((i) => i.isActive && i.quantity > 0)} onClick={() => setDrawer('dispatch')}>Send stock out</button>
              </div>
            )}
          </div>

          {isLoading || !data ? <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p> : (
            <>
              {tab === 'stock' && <StockTable items={data.items} canWrite={canWrite} onEdit={(i) => { setEditItem(i); setDrawer('item'); }} onAdjust={setAdjustItem} />}
              {tab === 'history' && <MovementsList customerId={customerId} refreshKey={refresh} />}
              {tab === 'report' && <ReportPanel data={data} canManage={MANAGERS.includes(user?.role ?? '')} />}
              {drawer === 'receive' && <ReceiveStockDrawer customerId={customerId} items={data.items} onClose={() => setDrawer(null)} onDone={done} />}
              {drawer === 'dispatch' && <DispatchStockDrawer customerId={customerId} items={data.items} onClose={() => setDrawer(null)} onDone={done} />}
              {drawer === 'item' && <ItemDrawer customerId={customerId} item={editItem} onClose={() => setDrawer(null)} onDone={done} />}
              {adjustItem && <AdjustStockDrawer item={adjustItem} onClose={() => setAdjustItem(null)} onDone={done} />}
            </>
          )}
        </>
      )}
    </div>
  );
}
