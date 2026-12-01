"use client";

import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Reading what the API prepared from portal data. A screen loads once, again
 * when the window gets focus, and again when the portal reports a change
 * (E1-E4): the feed is checked every few seconds, so a student entering an
 * account in the portal shows up here without a reload.
 */

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? '요청을 처리하지 못했어요.');
  return body as T;
}

export type LinkEvent = { id: number; kind: 'ACCOUNT_REGISTERED' | 'AID_AMOUNT_CHANGED' | 'ENROLLMENT_CHANGED' | 'RESOLUTION_STATUS_CHANGED'; ref: string; detail: string; occurred_at: string; interface: string };

const POLL_MS = 8000;

export function useLinked<T>(path: string): { data: T | null; problem: string | null; reload: () => Promise<void>; changedAt: number; syncedAt: number | null } {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [changedAt, setChangedAt] = useState(0);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const cursor = useRef<number | null>(null);

  const reload = useCallback(() => api<T>(path).then(next => { setData(next); setProblem(null); setSyncedAt(Date.now()); }).catch((caught: Error) => setProblem(caught.message)), [path]);

  useEffect(() => {
    void reload();
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    const check = () => {
      const first = cursor.current === null;
      return api<{ events: LinkEvent[] }>(`/api/backend/link/events?after=${cursor.current ?? 0}`).then(({ events }) => {
        cursor.current = events.length ? events[events.length - 1].id : cursor.current ?? 0;
        // The first answer only sets the starting point; later ones mean the portal changed.
        if (!first && events.length) { setChangedAt(Date.now()); return reload(); }
      }).catch(() => undefined);
    };
    void check();
    const timer = window.setInterval(() => { if (!document.hidden) void check(); }, POLL_MS);
    return () => { window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, [reload]);

  return { data, problem, reload, changedAt, syncedAt };
}

/** Opens a menu of the mock portal in a new tab. */
export const portalLink = (menu: string) => `/portal?open=${encodeURIComponent(menu)}`;
