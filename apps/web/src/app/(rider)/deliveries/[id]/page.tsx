'use client';

import { useState, use, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { toast } from 'sonner';
import { ChevronLeft, MarkerPin01, Phone, Package, File01, AlertCircle, CheckCircle, WifiOff, RefreshCcw01 } from '@untitled-ui/icons-react';
import { api } from '@/lib/api';
import { ProofOfDelivery } from '@/components/rider/ProofOfDelivery';
import { useAuth } from '@/context/auth-context';
import { useOfflineQueue } from '@/hooks/useOfflineQueue';
import { SelectField } from '@/components/ui/SelectField';
import { DateTimePicker } from '@/components/ui/DateTimePicker';
import { useConfirm } from '@/components/ui/ConfirmProvider';

const TRANSITIONS: Record<string, { label: string; nextStatus: string; className: string; requiresPod?: boolean }[]> = {
  ASSIGNED:           [{ label: 'Mark as Picked Up', nextStatus: 'PICKED_UP', className: 'bg-primary text-primary-foreground hover:bg-primary/90' }],
  PICKED_UP:          [{ label: 'Mark as In Transit', nextStatus: 'IN_TRANSIT', className: 'bg-primary text-primary-foreground hover:bg-primary/90' }],
  DISPATCHED: [
    { label: 'Confirm Delivered', nextStatus: 'DELIVERED', className: 'bg-green-600 text-white hover:bg-green-700', requiresPod: true },
    { label: 'Record Failed Attempt', nextStatus: 'DELIVERY_ATTEMPTED', className: 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100' },
  ],
  IN_TRANSIT: [
    { label: 'Confirm Delivered', nextStatus: 'DELIVERED', className: 'bg-green-600 text-white hover:bg-green-700', requiresPod: true },
    { label: 'Record Failed Attempt', nextStatus: 'DELIVERY_ATTEMPTED', className: 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100' },
  ],
  OUT_FOR_DELIVERY: [
    { label: 'Confirm Delivered', nextStatus: 'DELIVERED', className: 'bg-green-600 text-white hover:bg-green-700', requiresPod: true },
    { label: 'Record Failed Attempt', nextStatus: 'DELIVERY_ATTEMPTED', className: 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100' },
  ],
  DELIVERY_ATTEMPTED: [
    { label: 'Try Again (In Transit)', nextStatus: 'IN_TRANSIT', className: 'bg-amber-600 text-white hover:bg-amber-700' },
    { label: 'Confirm Delivered', nextStatus: 'DELIVERED', className: 'bg-green-600 text-white hover:bg-green-700', requiresPod: true },
    { label: 'Mark as Returned', nextStatus: 'RETURNED', className: 'border hover:bg-muted text-muted-foreground' },
  ],
};

const FAILURE_REASONS = [
  { value: 'RECIPIENT_NOT_AVAILABLE', label: 'Recipient not available' },
  { value: 'WRONG_ADDRESS', label: 'Wrong address' },
  { value: 'REFUSED_DELIVERY', label: 'Refused delivery' },
  { value: 'ACCESS_ISSUE', label: 'Access issue' },
  { value: 'OTHER', label: 'Other' },
];

const STATUS_LABEL: Record<string, string> = {
  ASSIGNED: 'Assigned', PICKED_UP: 'Picked Up', DISPATCHED: 'Dispatched',
  IN_TRANSIT: 'In Transit', OUT_FOR_DELIVERY: 'Out for Delivery',
  DELIVERY_ATTEMPTED: 'Attempted', DELIVERED: 'Delivered', RETURNED: 'Returned',
};

export default function RiderDeliveryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const confirm = useConfirm();
  const { user: _user } = useAuth();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [failedReason, setFailedReason] = useState('');
  const [reattemptAt, setReattemptAt] = useState('');
  const [showPod, setShowPod] = useState(false);
  const [cashCollected, setCashCollected] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const { queue, enqueue, removeEntry, isSyncing, sync } = useOfflineQueue();

  const myQueue = queue.filter((e) => e.packageId === id);

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  const wasSyncingRef = useRef(false);
  useEffect(() => {
    if (wasSyncingRef.current && !isSyncing) {
      qc.invalidateQueries({ queryKey: ['delivery-detail', id] });
      qc.invalidateQueries({ queryKey: ['my-deliveries'] });
    }
    wasSyncingRef.current = isSyncing;
  }, [isSyncing, qc, id]);

  const { data: pkg, isLoading } = useQuery({
    queryKey: ['delivery-detail', id],
    queryFn: () => api.get(`/deliveries/${id}`).then((r) => r.data),
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: ({ status, note: n, failedReason: fr, reattemptAt: ra, cashCollected: cash }: { status: string; note?: string; failedReason?: string; reattemptAt?: string; cashCollected?: number }) =>
      api.post(`/deliveries/${id}/status`, { status, note: n || undefined, failedReason: fr || undefined, reattemptAt: ra || undefined, cashCollected: cash }),
    onSuccess: (_, vars) => {
      toast.success(`Status updated to ${(STATUS_LABEL[vars.status] ?? vars.status).toLowerCase()}`);
      qc.invalidateQueries({ queryKey: ['delivery-detail', id] });
      qc.invalidateQueries({ queryKey: ['my-deliveries'] });
      setNote(''); setFailedReason(''); setReattemptAt('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Update failed'),
  });

  const codDue = Number(pkg?.codAmount ?? 0);
  const cashEntered = cashCollected.trim() !== '' && Number(cashCollected) >= 0;
  const cashAmount = cashEntered ? Number(cashCollected) : undefined;

  function handleTransition(t: { label: string; nextStatus: string; className: string; requiresPod?: boolean }) {
    if (t.requiresPod) {
      if (codDue > 0 && !cashEntered) {
        toast.error('Enter the cash you collected from the recipient first');
        return;
      }
      setShowPod(true);
      return;
    }
    const payload = {
      status: t.nextStatus,
      note: note || undefined,
      failedReason: t.nextStatus === 'DELIVERY_ATTEMPTED' ? failedReason : undefined,
      reattemptAt: t.nextStatus === 'DELIVERY_ATTEMPTED' && reattemptAt ? reattemptAt : undefined,
    };
    if (!isOnline) {
      enqueue({ type: 'status', packageId: id, ...payload });
      toast.info('Update saved — will sync automatically when you reconnect.');
      return;
    }
    statusMutation.mutate(payload);
  }

  function handlePodSuccess() {
    setShowPod(false);
    statusMutation.mutate({ status: 'DELIVERED', cashCollected: cashAmount });
  }

  function handlePodOfflineQueue(photoDataUrl?: string, signatureDataUrl?: string) {
    setShowPod(false);
    enqueue({ type: 'pod', packageId: id, photoDataUrl, signatureDataUrl, cashCollected: cashAmount });
    toast.info('Proof of delivery saved offline — will upload and mark delivered when you reconnect.');
  }

  if (isLoading) return (
    <div className="space-y-3 py-6">
      {[1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}
    </div>
  );
  if (!pkg || Array.isArray(pkg) || !pkg.status) return (
    <div className="space-y-4 py-6 text-center">
      <p className="font-semibold">Delivery not found</p>
      <p className="text-sm text-muted-foreground">It may have been reassigned or removed.</p>
      <Link href="/deliveries" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ChevronLeft className="h-4 w-4" /> Back to My Deliveries</Link>
    </div>
  );

  const transitions = TRANSITIONS[pkg.status] ?? [];
  const isComplete = ['DELIVERED', 'RETURNED', 'CANCELLED'].includes(pkg.status) && myQueue.length === 0;

  if (showPod) {
    return (
      <ProofOfDelivery
        packageId={id}
        isOffline={!isOnline}
        onSuccess={handlePodSuccess}
        onOfflineQueue={handlePodOfflineQueue}
        onCancel={() => setShowPod(false)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/deliveries" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="h-4 w-4" /> Back to My Deliveries
      </Link>

      {/* Offline banner */}
      {!isOnline && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>You are offline. Status updates and proof of delivery will be saved and synced automatically when you reconnect.</span>
        </div>
      )}

      {/* Syncing banner */}
      {isOnline && isSyncing && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          <RefreshCcw01 className="h-4 w-4 shrink-0 animate-spin" />
          <span>Syncing queued updates…</span>
        </div>
      )}

      {/* Queued updates for this delivery */}
      {myQueue.length > 0 && (
        <div className="rounded-lg border border-blue-300 bg-blue-50 px-4 py-3 space-y-2">
          <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide">
            {myQueue.length} update{myQueue.length > 1 ? 's' : ''} queued for sync
          </p>
          {myQueue.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-3 text-sm text-blue-900">
              <span>
                {entry.type === 'pod'
                  ? '📷 Proof of delivery + Delivered'
                  : `→ ${STATUS_LABEL[entry.status ?? ''] ?? entry.status}`}
                <span className="ml-1.5 text-xs text-blue-600">
                  {new Date(entry.queuedAt).toLocaleTimeString()}
                </span>
              </span>
              {!isOnline && (
                <button
                  onClick={async () => {
                    if (await confirm({
                      title: 'Discard queued update?',
                      description: 'This will permanently remove the unsynced delivery update from this device.',
                      confirmLabel: 'Discard update',
                      destructive: true,
                    })) removeEntry(entry.id);
                  }}
                  className="shrink-0 text-xs text-blue-500 hover:text-red-600 underline"
                >
                  Discard
                </button>
              )}
              {isOnline && !isSyncing && (
                <button
                  onClick={() => sync()}
                  className="shrink-0 rounded bg-blue-700 px-2 py-0.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Sync now
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Package info card */}
      <div className="rounded-xl border bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
        <div className="border-b bg-muted/40 px-5 py-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="text-xs text-muted-foreground">Tracking Number</p>
              <p className="font-mono text-lg font-bold text-primary">{pkg.trackingNumber}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide ${
              pkg.status === 'DELIVERED' ? 'bg-green-100 text-green-700' :
              pkg.status === 'IN_TRANSIT' ? 'bg-amber-100 text-amber-700' :
              'bg-blue-100 text-blue-700'
            }`}>
              {STATUS_LABEL[pkg.status] ?? pkg.status.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        <div className="divide-y px-5">
          <div className="py-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Deliver To</p>
            <p className="font-semibold">{pkg.recipient?.name}</p>
            {pkg.recipient?.phone && (
              <a href={`tel:${pkg.recipient.phone}`} className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                <Phone className="h-3.5 w-3.5" />
                {pkg.recipient.phone}
              </a>
            )}
            <div className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              <MarkerPin01 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span>{pkg.destStreet ? `${pkg.destStreet}, ` : ''}{pkg.destCity}</span>
            </div>
            {pkg.recipient?.deliveryNotes && (
              <p className="mt-2 text-xs text-muted-foreground italic">Note: {pkg.recipient.deliveryNotes}</p>
            )}
          </div>

          {(pkg.description || pkg.weight) && (
            <div className="py-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Package</p>
              {pkg.description && <div className="flex items-start gap-1.5 text-sm"><Package className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span>{pkg.description}</span></div>}
              {pkg.weight && <p className="mt-1 text-sm text-muted-foreground">{pkg.weight} kg</p>}
            </div>
          )}

          {pkg.specialInstructions && (
            <div className="py-4">
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 px-3 py-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-400">Special Instructions</p>
                  <p className="text-sm text-amber-800 dark:text-amber-300">{pkg.specialInstructions}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Status update */}
      {transitions.length > 0 && !isComplete && myQueue.filter((e) => e.type === 'status' || e.type === 'pod').length === 0 && (
        <div className="rounded-xl border bg-white dark:bg-gray-900 shadow-sm p-5 space-y-4">
          <h2 className="font-semibold">Update Status</h2>

          <div className="space-y-2">
            <label className="text-xs text-muted-foreground">Note {failedReason === 'OTHER' ? '(required)' : '(optional)'}</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Add a note…"
            />
          </div>

          {transitions.some((t) => t.nextStatus === 'DELIVERY_ATTEMPTED') && (
            <>
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">Failure reason</label>
                <SelectField value={failedReason} onChange={setFailedReason} placeholder="Select reason…" aria-label="Failed delivery reason" options={FAILURE_REASONS.map((r) => ({ value: r.value, label: r.label }))} />
              </div>
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground">Schedule reattempt (optional)</label>
                <DateTimePicker minDate={new Date().toISOString()} value={reattemptAt} onChange={setReattemptAt} aria-label="Schedule delivery reattempt date and time" />
              </div>
            </>
          )}

          {codDue > 0 && transitions.some((t) => t.requiresPod) && (
            <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-900">Collect ₦{codDue.toLocaleString('en-NG')} cash from the recipient</p>
              <label className="text-xs text-amber-900">Cash collected (₦)</label>
              <input
                type="number" inputMode="decimal" min="0" step="0.01"
                value={cashCollected}
                onChange={(e) => setCashCollected(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder={String(codDue)}
              />
            </div>
          )}

          <div className="grid gap-2.5">
            {transitions.map((t) => (
              <button
                key={t.nextStatus}
                disabled={statusMutation.isPending}
                onClick={() => handleTransition(t)}
                className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:opacity-60 transition-colors ${t.className}`}
              >
                {t.requiresPod && <File01 className="h-4 w-4" />}
                {statusMutation.isPending ? '…' : t.label}
              </button>
            ))}
          </div>

          {transitions.some((t) => t.requiresPod) && (
            <p className="text-center text-xs text-muted-foreground">
              {isOnline
                ? 'Marking as delivered requires proof of delivery (photo or signature)'
                : 'Offline: proof of delivery will be captured and uploaded when you reconnect'}
            </p>
          )}
        </div>
      )}

      {myQueue.length > 0 && !isComplete && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 dark:bg-blue-900/10 p-5 text-center text-sm text-blue-800 dark:text-blue-300">
          Update queued — the status panel will reappear after it syncs.
        </div>
      )}

      {isComplete && (
        <div className="rounded-xl border border-green-200 bg-green-50 dark:bg-green-900/20 p-5 text-center">
          <CheckCircle className="mx-auto mb-2 h-8 w-8 text-green-600" />
          <p className="font-semibold text-green-800 dark:text-green-400">Delivery Complete</p>
          <p className="text-sm text-green-700 dark:text-green-500">Status: {STATUS_LABEL[pkg.status] ?? pkg.status}</p>
        </div>
      )}
    </div>
  );
}
