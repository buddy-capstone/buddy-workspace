"use client";

import { useCallback, useEffect, useState } from 'react';
import { Button, Spinner } from '@heroui/react';
import { registerMembers, seatOf, type PortalAccount, type Seat } from '@/lib/core/roles.ts';
import { Avatar, Icon } from './ui';

/*
 * BUDDY has no accounts of its own. A person continues with the account they
 * use in the mock portal (the same cookie), so name, unit and role come from
 * there and an account added in the portal works here at once. Students have
 * no seat. Picking an account is a demo stand-in, not authentication.
 */

type Listed = PortalAccount & { staff: boolean };
export interface Gate {
  state: 'loading' | 'signin' | 'ready';
  seat: Seat | null;
  accounts: Listed[];
  /** Why there is no seat although an account or the API answered. */
  problem: string | null;
  signIn: (account: string) => Promise<void>;
  signOut: () => void;
  retry: () => void;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(body?.error?.message ?? '요청을 처리하지 못했어요.'), { status: response.status });
  return body as T;
}

type Loaded = { seat: Seat | null; accounts: Listed[]; problem: string | null };

async function loadGate(): Promise<Loaded> {
  try {
    const accounts = (await api<{ accounts: Listed[] }>('/api/backend/portal/accounts')).accounts.filter(account => account.staff);
    registerMembers(accounts);
    const me = await api<{ user: PortalAccount }>('/api/backend/portal/me').catch((caught: Error & { status?: number }) => {
      if (caught.status === 401) return null;
      throw caught;
    });
    const seat = me ? seatOf(me.user) : null;
    return { seat, accounts, problem: me && !seat ? `${me.user.name} 계정은 학생 계정이라 BUDDY를 쓸 수 없어요.` : null };
  } catch (caught) {
    return { seat: null, accounts: [], problem: (caught as Error).message };
  }
}

export function usePortalSeat(): Gate {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const load = useCallback(() => loadGate().then(setLoaded), []);
  useEffect(() => { void load(); }, [load]);
  const setProblem = (problem: string | null) => setLoaded(current => ({ seat: null, accounts: current?.accounts ?? [], problem }));

  const signIn = useCallback(async (account: string) => {
    try {
      await api('/api/backend/portal-session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account }) });
      await load();
    } catch (caught) { setProblem((caught as Error).message); }
  }, [load]);
  const signOut = useCallback(() => {
    void fetch('/api/backend/portal-session', { method: 'DELETE' }).catch(() => undefined).then(() => {
      window.history.replaceState(null, '', window.location.pathname);
      setLoaded(current => ({ seat: null, accounts: current?.accounts ?? [], problem: null }));
    });
  }, []);

  return {
    state: !loaded ? 'loading' : loaded.seat ? 'ready' : 'signin', seat: loaded?.seat ?? null, accounts: loaded?.accounts ?? [],
    problem: loaded?.problem ?? null, signIn, signOut, retry: () => void load(),
  };
}

export function PortalSignIn({ gate }: { gate: Gate }) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const units = [...new Set(gate.accounts.map(account => account.unit))];
  const pick = async (id: string) => { setBusy(id); await gate.signIn(id); setBusy(null); };

  if (gate.state === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="flex items-center gap-3 text-sm text-muted"><Spinner size="sm" />업무 공간을 불러오는 중</div>
        {/* Server-rendered text for the connected smoke test. */}
        <span className="sr-only">BUDDY 문서·업무 워크스페이스</span>
      </div>
    );
  }
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-8">
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <span className="grid size-7 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">b.</span>BUDDY
          </p>
          <h1 className="mt-6 text-[26px] font-semibold leading-[1.35] tracking-[-0.02em]">포털 계정으로<br />장학 업무를 이어서 해요</h1>
          <p className="mt-2 text-[15px] text-muted">머전대학교 포털 옆에서 준비와 확인을 맡아요</p>
        </div>
        {gate.problem && <p role="alert" className="mb-3 rounded-lg bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger-soft-foreground)]">{gate.problem}</p>}
        {!picking ? (
          <div className="flex flex-col gap-3">
            <Button variant="primary" className="h-13 w-full gap-2 text-[16px]" isDisabled={!gate.accounts.length} onPress={() => setPicking(true)}>
              <Icon name="building" size={18} />머전대학교 포털 계정으로 계속하기
            </Button>
            {!gate.accounts.length && <Button variant="secondary" className="h-11 w-full" onPress={gate.retry}>다시 연결</Button>}
            <p className="text-[13px] text-muted">교직원 계정 · 시연용이며 실제 인증이 아니에요</p>
          </div>
        ) : (
          <section aria-label="포털 계정" className="overflow-hidden ios-card">
            <h2 className="flex items-center justify-between px-5 py-3.5 text-[15px] font-semibold">포털 계정<button type="button" onClick={() => setPicking(false)} className="text-sm font-medium text-accent outline-none focus-visible:underline">취소</button></h2>
            <div className="max-h-[56dvh] overflow-y-auto">
              {units.map(unit => (
                <div key={unit}>
                  <p className="border-t border-border bg-block px-5 py-1.5 text-xs font-medium text-muted">{unit}</p>
                  {gate.accounts.filter(account => account.unit === unit).map(account => (
                    <button key={account.id} type="button" disabled={busy !== null} onClick={() => void pick(account.id)}
                      className="flex w-full items-center gap-3 border-t border-border px-5 py-2.5 text-left outline-none transition-colors hover:bg-stat focus-visible:bg-stat disabled:opacity-60">
                      <Avatar name={account.name} size={32} />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{account.name}</span><span className="block truncate text-xs text-muted">{account.role_label}</span></span>
                      {busy === account.id ? <Spinner size="sm" /> : <Icon name="chevron" size={14} className="text-muted" />}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}
        <p className="mt-8 border-t border-[var(--line)] pt-4 text-[13px] text-muted"><a href="/portal" className="font-medium text-accent outline-none focus-visible:underline">머전대학교 포털</a>에서 만든 교직원 계정이 여기에 나와요</p>
      </div>
    </main>
  );
}
