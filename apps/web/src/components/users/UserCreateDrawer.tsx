'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Drawer } from '@/components/ui/Drawer';
import { SelectField } from '@/components/ui/SelectField';
import { toast } from 'sonner';
import { api } from '@/lib/api';

const ROLES = ['ADMINISTRATOR', 'MANAGER', 'DISPATCHER', 'ACCOUNTANT', 'RIDER'];

interface Props { onClose: () => void }

export function UserCreateDrawer({ onClose }: Props) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', role: 'DISPATCHER' });
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const mutation = useMutation({
    mutationFn: () => api.post('/users', { ...form, password: undefined }).then((r) => r.data),
    onSuccess: (user: any) => {
      toast.success(user?.invite?.emailed ? `User created. An invitation was emailed to ${user.email}.` : 'User created, but the invitation email could not be sent.');
      qc.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Failed to create user'),
  });

  const fields = [
    { key: 'firstName', label: 'First Name *', type: 'text' },
    { key: 'lastName', label: 'Last Name *', type: 'text' },
    { key: 'email', label: 'Email *', type: 'email' },
    { key: 'phone', label: 'Phone', type: 'tel' },
  ] as const;

  const valid = form.firstName && form.lastName && form.email;

  return (
    <Drawer
      title="New Staff User"
      onClose={onClose}
      footer={
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 rounded-md border py-2 text-sm font-medium hover:bg-muted">Cancel</button>
          <button
            disabled={!valid || mutation.isPending}
            onClick={() => mutation.mutate()}
            className="flex-1 rounded-md bg-primary py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
          >
            {mutation.isPending ? 'Creating…' : 'Create User'}
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(({ key, label, type }) => (
          <div key={key} className={`space-y-1 ${key === 'email' ? 'sm:col-span-2' : ''}`}>
            <label className="text-sm font-medium">{label}</label>
            <input
              type={type}
              value={form[key]}
              onChange={(e) => set(key, e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        ))}

        <div className="space-y-1 sm:col-span-2">
          <label className="text-sm font-medium">Role *</label>
          <SelectField value={form.role} onChange={(value) => set('role', value)} options={ROLES.map((role) => ({ value: role, label: role.replaceAll('_', ' ') }))} aria-label="Role" />
        </div>
      </div>
    </Drawer>
  );
}

