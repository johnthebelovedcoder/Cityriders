'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { File01, DownloadCloud01, CheckCircle, Clock, AlertCircle, XClose, ChevronRight } from '@untitled-ui/icons-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';

const DRAFT_BADGE = { cls: 'bg-gray-100 text-gray-700', label: 'Draft', icon: File01 };

const STATUS_BADGE: Record<string, { cls: string; label: string; icon: typeof CheckCircle }> = {
  DRAFT:          DRAFT_BADGE,
  SENT:           { cls: 'bg-blue-100 text-blue-700',   label: 'Sent',     icon: Clock },
  PAID:           { cls: 'bg-green-100 text-green-700', label: 'Paid',     icon: CheckCircle },
  PARTIALLY_PAID: { cls: 'bg-amber-100 text-amber-700', label: 'Partial',  icon: Clock },
  OVERDUE:        { cls: 'bg-red-100 text-red-700',     label: 'Overdue',  icon: AlertCircle },
  CANCELLED:      { cls: 'bg-gray-100 text-gray-400',   label: 'Cancelled', icon: XClose },
};

const fmt = (n: number | string) => `₦${Number(n).toLocaleString()}`;

function InvoiceDrawer({ invId, onClose }: { invId: string; onClose: () => void }) {
  const { data: inv, isLoading } = useQuery({
    queryKey: ['invoice', invId],
    queryFn: () => api.get(`/portal/invoices/${invId}`).then((r) => r.data),
    enabled: !!invId,
  });

  const [downloading, setDownloading] = useState(false);
  async function downloadPdf() {
    setDownloading(true);
    try {
      const res = await api.get(`/portal/invoices/${invId}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv?.invoiceNumber ?? 'invoice'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not download the invoice. Please try again.');
    } finally {
      setDownloading(false);
    }
  }

  const badge = inv ? (STATUS_BADGE[inv.status] ?? DRAFT_BADGE) : DRAFT_BADGE;
  const BadgeIcon = badge.icon;
  const totalPaid = (inv?.payments ?? []).reduce((s: number, p: any) => s + Number(p.amount), 0);
  const remaining = inv ? Number(inv.totalAmount) - totalPaid : 0;

  return (
    <Drawer
      title={isLoading ? 'Loading…' : inv?.invoiceNumber ?? 'Invoice'}
      onClose={onClose}
      width="lg"
    >
      {isLoading && (
        <div className="py-16 text-center text-muted-foreground text-sm">Loading invoice…</div>
      )}

      {!isLoading && inv && (
        <div className="space-y-6">
          {/* Header meta */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Invoice Number</p>
              <p className="font-mono font-semibold">{inv.invoiceNumber}</p>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
              <BadgeIcon className="h-3 w-3" />
              {badge.label}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-lg border bg-muted/30 p-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Billing Period</p>
              <p className="font-medium text-xs">
                {new Date(inv.billingPeriodStart).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                {' – '}
                {new Date(inv.billingPeriodEnd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Due Date</p>
              <p className={`font-medium text-xs ${remaining > 0 && new Date(inv.dueDate) < new Date() ? 'text-red-600' : ''}`}>
                {new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                {remaining > 0 && new Date(inv.dueDate) < new Date() ? ' · Overdue' : ''}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Issue Date</p>
              <p className="font-medium text-xs">{new Date(inv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-0.5">Items Billed</p>
              <p className="font-medium text-xs">{(inv.lineItems ?? []).length} line items</p>
            </div>
          </div>

          {/* Line Items */}
          <div>
            <h3 className="text-sm font-semibold mb-3">Deliveries Billed</h3>
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/40 text-left border-b">
                    <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Description</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Tracking #</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Qty</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Unit</th>
                    <th className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(inv.lineItems ?? []).map((item: any) => (
                    <tr key={item.id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5 text-xs">{item.description}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{item.trackingNumber ?? '—'}</td>
                      <td className="px-3 py-2.5 text-xs text-right text-muted-foreground">{item.quantity}</td>
                      <td className="px-3 py-2.5 text-xs font-mono text-right text-muted-foreground">{fmt(item.unitPrice)}</td>
                      <td className="px-3 py-2.5 text-xs font-mono font-semibold text-right">{fmt(item.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals */}
          <div className="flex justify-end">
            <div className="w-56 space-y-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span><span className="font-mono">{fmt(inv.subtotal)}</span>
              </div>
              {Number(inv.vatAmount) > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>VAT ({(Number(inv.vatRate) * 100).toFixed(0)}%)</span>
                  <span className="font-mono">{fmt(inv.vatAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base border-t pt-2">
                <span>Total</span><span className="font-mono">{fmt(inv.totalAmount)}</span>
              </div>
              {totalPaid > 0 && (
                <>
                  <div className="flex justify-between text-green-600 text-sm">
                    <span>Paid</span><span className="font-mono">− {fmt(totalPaid)}</span>
                  </div>
                  <div className={`flex justify-between font-semibold border-t pt-2 ${remaining <= 0 ? 'text-green-600' : 'text-amber-600'}`}>
                    <span>Balance</span><span className="font-mono">{fmt(Math.max(remaining, 0))}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Payment History */}
          {(inv.payments ?? []).length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-3">Payment History</h3>
              <div className="rounded-lg border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/40 border-b">
                      {['Date', 'Amount', 'Method', 'Reference'].map((h) => (
                        <th key={h} className="px-3 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide text-left">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {inv.payments.map((p: any) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">
                          {new Date(p.recordedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="px-3 py-2.5 text-xs font-mono font-semibold text-green-600">{fmt(p.amount)}</td>
                        <td className="px-3 py-2.5 text-xs">{p.method.replace('_', ' ')}</td>
                        <td className="px-3 py-2.5 text-xs text-muted-foreground">{p.reference ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PDF download: sent with the customer's sign-in, so it is fetched and saved here */}
          <div className="flex justify-end">
            <button
              onClick={downloadPdf}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-60"
            >
              <DownloadCloud01 className="h-4 w-4" />
              {downloading ? 'Preparing…' : 'Download PDF'}
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}

export default function InvoicesPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['portal-invoices'],
    queryFn: () => api.get('/portal/invoices').then((r) => r.data),
  });

  if (isLoading) return <div className="py-20 text-center text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Invoices</h1>
        <p className="text-muted-foreground">Your billing history and payment records</p>
      </div>

      {invoices.length === 0 ? (
        <div className="rounded-xl border bg-card px-6 py-20 text-center">
          <File01 className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium">No invoices yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Invoices appear here when your account is billed on its billing cycle</p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                {['Invoice #', 'Period', 'Items', 'Amount', 'Due Date', 'Status', ''].map((h) => (
                  <th key={h} className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {invoices.map((inv: any) => {
                const badge = STATUS_BADGE[inv.status] ?? DRAFT_BADGE;
                const BadgeIcon = badge.icon;
                const isOverdue = inv.status !== 'PAID' && inv.status !== 'CANCELLED' && new Date(inv.dueDate) < new Date();
                return (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedId(inv.id)}
                    className="hover:bg-muted/20 transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-primary">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {new Date(inv.billingPeriodStart).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                      {' – '}
                      {new Date(inv.billingPeriodEnd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{inv._count?.lineItems ?? 0} deliveries</td>
                    <td className="px-4 py-3 font-semibold">{fmt(inv.totalAmount)}</td>
                    <td className={`px-4 py-3 text-xs ${isOverdue ? 'text-red-600 font-medium' : 'text-muted-foreground'}`}>
                      {new Date(inv.dueDate).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      {isOverdue && ' · Overdue'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                        <BadgeIcon className="h-3 w-3" />
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedId && <InvoiceDrawer invId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
