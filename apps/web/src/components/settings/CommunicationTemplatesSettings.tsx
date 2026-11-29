'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';

type Template = {
  id: string;
  event: string;
  label: string;
  subject: string;
  body: string;
};

const VARIABLE_HINTS: Record<string, string[]> = {
  ORDER_RECEIVED:      ['{{trackingNumber}}', '{{customerName}}'],
  DELIVERY_COMPLETED:  ['{{trackingNumber}}', '{{customerName}}', '{{recipientName}}', '{{deliveryDate}}'],
  UNSUCCESSFUL_ATTEMPT:['{{trackingNumber}}', '{{customerName}}', '{{recipientName}}', '{{attemptDate}}', '{{reason}}'],
  REATTEMPT_PLANNED:   ['{{trackingNumber}}', '{{customerName}}', '{{reattemptDate}}'],
};

function TemplateCard({ tpl, onSave }: { tpl: Template; onSave: (id: string, subject: string, body: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [subject, setSubject] = useState(tpl.subject);
  const [body, setBody] = useState(tpl.body);
  const inp = 'w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

  function handleSave() {
    onSave(tpl.id, subject, body);
    setEditing(false);
  }

  function handleCancel() {
    setSubject(tpl.subject);
    setBody(tpl.body);
    setEditing(false);
  }

  const hints = VARIABLE_HINTS[tpl.event] ?? [];

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
        <div>
          <p className="font-semibold text-sm">{tpl.label}</p>
          <p className="text-xs text-muted-foreground capitalize">{tpl.event.replace(/_/g, ' ').toLowerCase()}</p>
        </div>
        {!editing && (
          <button onClick={() => setEditing(true)} className="rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted">
            Edit
          </button>
        )}
      </div>

      <div className="p-5 space-y-3">
        {hints.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {hints.map((v) => (
              <span key={v} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{v}</span>
            ))}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Subject</label>
          {editing ? (
            <input className={inp} value={subject} onChange={(e) => setSubject(e.target.value)} />
          ) : (
            <p className="text-sm">{tpl.subject}</p>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Message body</label>
          {editing ? (
            <textarea className={`${inp} resize-y`} rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          ) : (
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{tpl.body}</p>
          )}
        </div>

        {editing && (
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={handleCancel} className="rounded-lg border px-4 py-2 text-sm">Cancel</button>
            <button onClick={handleSave} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function CommunicationTemplatesSettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery<Template[]>({
    queryKey: ['comm-templates'],
    queryFn: () => api.get('/settings/communication-templates').then((r) => r.data),
  });

  const saveMut = useMutation({
    mutationFn: ({ id, subject, body }: { id: string; subject: string; body: string }) =>
      api.patch(`/settings/communication-templates/${id}`, { subject, body }).then((r) => r.data),
    onSuccess: () => {
      toast.success('Template saved');
      qc.invalidateQueries({ queryKey: ['comm-templates'] });
    },
    onError: () => toast.error('Failed to save template'),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground py-8 text-center">Loading templates…</p>;

  const templates = data ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-base font-semibold">Communication Templates</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Standard message templates used by Customer Service when updating customers. Variables in <span className="font-mono">{'{{curly braces}}'}</span> are replaced with actual values when sending.
        </p>
      </div>

      <div className="space-y-4">
        {templates.map((tpl) => (
          <TemplateCard key={tpl.id} tpl={tpl} onSave={(id, subject, body) => saveMut.mutate({ id, subject, body })} />
        ))}
      </div>
    </div>
  );
}
