'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, FileCheck01 } from '@untitled-ui/icons-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Drawer } from '@/components/ui/Drawer';
import { ExpenseReceiptViewer } from './ExpenseReceiptViewer';

interface Props { expense: any; onClose: () => void; onEdit?: () => void; canCorrect?: boolean }

export function ExpenseDetailDrawer({ expense, onClose, onEdit, canCorrect = false }: Props) {
  const [showReceipt, setShowReceipt] = useState(false);
  const [showCorrection, setShowCorrection] = useState(false);
  const [newAmount, setNewAmount] = useState(String(expense.amount ?? ''));
  const [correctionReason, setCorrectionReason] = useState('');
  const qc = useQueryClient();
  const correction = useMutation({
    mutationFn: () => api.post(`/expenses/${expense.id}/corrections`, { newAmount: Number(newAmount), reason: correctionReason.trim() }),
    onSuccess: () => { toast.success('Expense correction recorded'); qc.invalidateQueries({ queryKey: ['expenses'] }); onClose(); },
    onError: () => toast.error('Could not record expense correction'),
  });
  const value = (text: unknown) => text == null || text === '' ? '—' : String(text);
  const canEdit = ['PendingApproval', 'Rejected'].includes(expense.approvalStatus ?? expense.status);
  const isApproved = (expense.approvalStatus ?? expense.status) === 'Approved';
  return <>
    <Drawer title="Expense details" onClose={onClose} width="lg" footer={<div className="space-y-2">{canEdit && onEdit && <button onClick={onEdit} className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground">Edit Expense</button>}{isApproved && canCorrect && !showCorrection && <button onClick={() => setShowCorrection(true)} className="w-full rounded-lg border py-2.5 text-sm font-semibold hover:bg-muted">Record amount correction</button>}{showCorrection && <div className="flex gap-2"><button disabled={correction.isPending} onClick={() => setShowCorrection(false)} className="flex-1 rounded-lg border py-2.5 text-sm font-medium">Cancel</button><button disabled={correction.isPending || !correctionReason.trim() || Number(newAmount) <= 0} onClick={() => correction.mutate()} className="flex-1 rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">{correction.isPending ? 'Saving…' : 'Save correction'}</button></div>}</div>}>
      <div className="space-y-5">
        <div className="rounded-xl border bg-muted/20 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount</p><p className="mt-1 text-2xl font-bold">₦{Number(expense.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}</p></div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            ['Category', String(expense.category ?? '').replaceAll('_', ' ')],
            ['Payment method', String(expense.paymentMethod ?? '—').replaceAll('_', ' ')],
            ['Payee / Vendor', expense.payee ?? expense.paidTo],
            ['Rider', expense.rider ? `${expense.rider.user?.firstName ?? ''} ${expense.rider.user?.lastName ?? ''}`.trim() : '—'],
            ['Vehicle', expense.vehicle?.plateNumber],
            ['Expense date and time', (expense.expenseDate ?? expense.date) ? new Date(expense.expenseDate ?? expense.date).toLocaleString() : '—'],
            ['Approval status', expense.approvalStatus ?? expense.status],
            ['Recorded by', expense.recordedBy ? `${expense.recordedBy.firstName} ${expense.recordedBy.lastName}` : '—'],
            ['Recorded at', expense.createdAt ? new Date(expense.createdAt).toLocaleString() : '—'],
          ].map(([label, text]) => <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-medium">{value(text)}</dd></div>)}
        </dl>
        <div><p className="text-xs font-medium text-muted-foreground">Description</p><p className="mt-1 whitespace-pre-wrap text-sm">{value(expense.description)}</p></div>
        {expense.approvalNote && <div><p className="text-xs font-medium text-muted-foreground">Approval note</p><p className="mt-1 text-sm">{expense.approvalNote}</p></div>}
        {showCorrection && <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/50 p-4 dark:bg-amber-950/20"><div><p className="text-sm font-semibold">Correct approved expense</p><p className="text-xs text-muted-foreground">The existing amount and correction reason will be retained in the audit history.</p></div><label className="block space-y-1 text-xs font-medium">Correct amount (NGN)<input required type="number" min="0.01" step="0.01" value={newAmount} onChange={(event) => setNewAmount(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm" /></label><label className="block space-y-1 text-xs font-medium">Reason<input required minLength={5} value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm" placeholder="Explain why the amount needs correction" /></label></div>}
        {!!expense.corrections?.length && <div className="space-y-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Correction history</p>{expense.corrections.map((item: any) => <div key={item.id} className="rounded-md border p-3 text-sm"><p className="font-medium">₦{Number(item.previousAmount).toLocaleString('en-NG')} → ₦{Number(item.newAmount).toLocaleString('en-NG')}</p><p className="mt-1">{item.reason}</p><p className="mt-1 text-xs text-muted-foreground">{item.correctedBy?.firstName} {item.correctedBy?.lastName} · {new Date(item.createdAt).toLocaleString()}</p></div>)}</div>}
        {expense.hasReceipt && <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-3"><div className="flex min-w-0 items-center gap-2"><FileCheck01 className="h-5 w-5 shrink-0 text-emerald-600" /><span className="truncate text-sm">{expense.attachmentFileName ?? 'Receipt attached'}</span></div><button onClick={() => setShowReceipt(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border bg-background px-3 py-2 text-xs font-semibold hover:bg-muted"><Eye className="h-3.5 w-3.5" /> View receipt</button></div>}
      </div>
    </Drawer>
    {showReceipt && <ExpenseReceiptViewer expenseId={expense.id} onClose={() => setShowReceipt(false)} />}
  </>;
}
