'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '@/lib/api';

export type QueueEntry = {
  id: string;
  packageId: string;
  type: 'status' | 'pod';
  status?: string;
  note?: string;
  failedReason?: string;
  reattemptAt?: string;
  photoDataUrl?: string;
  signatureDataUrl?: string;
  cashCollected?: number;
  queuedAt: string;
};

const QUEUE_KEY = 'cr_offline_queue';

function readQueue(): QueueEntry[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueueEntry[]) : [];
  } catch {
    return [];
  }
}

function persistQueue(queue: QueueEntry[]) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch { /* ignore */ }
}

export function useOfflineQueue() {
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const syncingRef = useRef(false);

  useEffect(() => {
    setQueue(readQueue());
  }, []);

  const enqueue = useCallback((entry: Omit<QueueEntry, 'id' | 'queuedAt'>): string => {
    const newEntry: QueueEntry = {
      ...entry,
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      queuedAt: new Date().toISOString(),
    };
    setQueue((prev) => {
      const next = [...prev, newEntry];
      persistQueue(next);
      return next;
    });
    return newEntry.id;
  }, []);

  const removeEntry = useCallback((id: string) => {
    setQueue((prev) => {
      const next = prev.filter((e) => e.id !== id);
      persistQueue(next);
      return next;
    });
  }, []);

  const sync = useCallback(async () => {
    if (syncingRef.current) return;
    const current = readQueue();
    if (current.length === 0) return;
    syncingRef.current = true;
    setIsSyncing(true);

    for (const entry of current) {
      try {
        if (entry.type === 'status') {
          await api.post(`/deliveries/${entry.packageId}/status`, {
            status: entry.status,
            note: entry.note || undefined,
            failedReason: entry.failedReason || undefined,
            reattemptAt: entry.reattemptAt || undefined,
            cashCollected: entry.cashCollected,
          });
        } else if (entry.type === 'pod') {
          const form = new FormData();
          if (entry.photoDataUrl) {
            const blob = await fetch(entry.photoDataUrl).then((r) => r.blob());
            form.append('photo', blob, 'photo.jpg');
          }
          if (entry.signatureDataUrl) {
            const blob = await fetch(entry.signatureDataUrl).then((r) => r.blob());
            form.append('signature', blob, 'signature.png');
          }
          await api.post(`/deliveries/${entry.packageId}/proof`, form, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          await api.post(`/deliveries/${entry.packageId}/status`, { status: 'DELIVERED', cashCollected: entry.cashCollected });
        }
        setQueue((prev) => {
          const next = prev.filter((e) => e.id !== entry.id);
          persistQueue(next);
          return next;
        });
      } catch {
        // Stop on first failure — preserve submission order
        break;
      }
    }

    syncingRef.current = false;
    setIsSyncing(false);
  }, []);

  useEffect(() => {
    const handleOnline = () => { sync(); };
    window.addEventListener('online', handleOnline);
    if (typeof navigator !== 'undefined' && navigator.onLine) sync();
    return () => window.removeEventListener('online', handleOnline);
  }, [sync]);

  return {
    queue,
    enqueue,
    removeEntry,
    sync,
    isSyncing,
    pendingCount: queue.length,
  };
}
