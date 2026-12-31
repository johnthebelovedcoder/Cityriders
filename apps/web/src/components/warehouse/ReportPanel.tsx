'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { SelectField } from '@/components/ui/SelectField';
import { btnGhost, btnPrimary, errMsg, StockData, WEEKDAYS } from './shared';

export function ReportPanel({ data, canManage }: { data: StockData; canManage: boolean }) {
  const qc = useQueryClient();
  const c = data.customer;
  const [showPreview, setShowPreview] = useState(false);

  const preview = useQuery<{ to: string | null; subject: string; html: string }>({
    queryKey: ['stock-report-preview', c.id],
    queryFn: () => api.get(`/warehouse/customers/${c.id}/report/preview`).then((r) => r.data),
    enabled: showPreview,
    staleTime: 0,
  });
  const settings = useMutation({
    mutationFn: (dto: { enabled?: boolean; day?: number }) => api.patch(`/warehouse/customers/${c.id}/report-settings`, dto),
    onSuccess: () => { toast.success('Report settings saved'); qc.invalidateQueries({ queryKey: ['warehouse-stock', c.id] }); },
    onError: (e) => toast.error(errMsg(e, 'Could not save')),
  });
  const send = useMutation({
    mutationFn: () => api.post(`/warehouse/customers/${c.id}/report/send`, {}).then((r) => r.data),
    onSuccess: (d) => { toast.success(`Report sent to ${d.to}`); qc.invalidateQueries({ queryKey: ['warehouse-stock', c.id] }); },
    onError: (e) => toast.error(errMsg(e, 'Could not send the report')),
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border bg-white p-5 dark:bg-gray-900">
        <h3 className="font-semibold">Weekly stock report</h3>
        <p className="text-sm text-muted-foreground">
          Emails {c.email ? <strong>{c.email}</strong> : 'the customer (no email on file yet)'} the stock held, what came in and what was sent out over the past 7 days.
          {c.stockReportLastSentAt && ` Last sent ${new Date(c.stockReportLastSentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`}
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={!canManage || settings.isPending} checked={c.stockReportEnabled} onChange={(e) => settings.mutate({ enabled: e.target.checked })} />
          Send automatically every week
        </label>
        {c.stockReportEnabled && (
          <div className="flex max-w-xs items-center gap-2 text-sm">
            <span>On</span>
            <SelectField className="flex-1" value={String(c.stockReportDay)} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} onChange={(v) => canManage && settings.mutate({ day: Number(v) })} aria-label="Day of the week" />
            <span className="text-muted-foreground">at 8am</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <button className={btnGhost} onClick={() => setShowPreview((s) => !s)}>{showPreview ? 'Hide preview' : 'Preview report'}</button>
          {canManage && <button className={btnPrimary} disabled={send.isPending || !c.email} onClick={() => send.mutate()}>{send.isPending ? 'Sending…' : 'Send now'}</button>}
        </div>
      </div>
      {showPreview && (
        <div className="overflow-hidden rounded-xl border bg-white">
          {preview.isLoading ? <p className="p-6 text-sm text-muted-foreground">Building preview…</p> : (
            <>
              <p className="border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground">Subject: {preview.data?.subject}</p>
              <iframe title="Report preview" sandbox="" srcDoc={preview.data?.html} className="h-[560px] w-full" />
            </>
          )}
        </div>
      )}
    </div>
  );
}
