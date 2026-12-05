"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import styles from "./portal.module.css";

/*
 * Mock "머전대학교" portal: sign-in by picking an account, menus by role,
 * screens to look things up, and the few steps a person saves here (bringing a
 * BUDDY draft in, creating and registering award rows, adding staff accounts).
 * Data comes from the demo database through /api/backend/portal; the API
 * decides what each account may open and do.
 */

type MenuItem = { id: string; label: string; implemented: boolean };
type MenuGroup = { id: string; label: string; items: MenuItem[] };
type Me = {
  user: { id: string; name: string; role: string; role_label: string; unit: string; student_no: string | null };
  service: string; university: string; today: string; notice: string;
  menus: MenuGroup[]; frequent: MenuItem[];
  notices: { id: number; title: string; posted_on: string; author: string }[];
};
type Account = { id: string; name: string; role: string; role_label: string; unit: string };
type Column = { key: string; label: string; kind: string };
type Row = Record<string, string | number | null>;
type Filter = { key: string; label: string; type: "select" | "text"; options?: { value: string; label: string }[]; value: string };
type ScreenData = {
  menu: { id: string; label: string; group: string }; implemented: boolean; page: number; page_size: number;
  filters: Filter[]; columns: Column[]; rows: Row[]; total: number; summary: { label: string; value: string }[]; detail_label?: string; detail_kind?: "attachment" | "resolution" | "inbox";
  writable?: boolean; selectable?: boolean; actions?: ScreenAction[]; form?: ScreenForm | null; subs?: { title: string; columns: Column[]; rows: Row[] }[]; guide?: string; list_title?: string;
};
type ScreenAction = { key: string; label: string; confirm: string; primary: boolean };
type FormField = { key: string; label: string; type: "text" | "select"; depends_on?: string; options?: { value: string; label: string; when?: string }[] };
type ScreenForm = { action: string; title: string; submit: string; note: string; confirm?: string; fields: FormField[] };
type Done = { link?: { label: string; href: string }; message: string; next_menu?: string | null; values?: Record<string, string>; open?: string; id?: string | null };
type InboxItem = {
  id: number; title: string; file_name: string; status: "PENDING" | "IMPORTED" | "RETURNED"; sender: string; unit: string; note: string;
  term: string; scholarship: string; row_count: number; total_amount: number; problems: number; rows: Row[];
  kind: "AWARD_ROSTER" | "RESOLUTION_DRAFT" | "SETTINGS_DRAFT"; summary: string; edoc_no: string; columns?: Column[];
};
/** A menu to open with conditions already chosen, e.g. right after an import. */
type Jump = { label: string; values?: Record<string, string>; open?: string; at: number };
type Attachment = { doc_no: string; title: string; sender: string; file_name: string; hint: string; columns: Column[]; rows: Row[]; total: number; truncated: boolean; summary: { label: string; value: string }[] };
type Voucher = {
  id: string; status: string; fiscal_year: number; term: string; accounting: string; fund: string; account: { hang: string; mok: string };
  unit: string; drafter: string; drafted_on: string; title: string; scholarship: string; summary: string; amount: number; amount_korean: string;
  headcount: number; funds_received_on: string; paid_on: string;
  basis: { doc_no: string; title: string; dated_on: string; status: string };
  pay_types: { label: string; count: number; amount: number }[]; approvals: { role: string; name: string; state: string }[];
  attachments: string[]; payees: Row[];
  note: string; edoc_no: string; deadline: string; editable: boolean; cancellable: boolean; from_buddy: boolean;
  program: string; category: string;
  budget: { unit: string; account: string; item: string; amount: number | null; this: number; spent: number; left: number | null };
  entries: { debit: { item: string; amount: number; note: string }[]; credit: { item: string; amount: number; note: string }[] };
  basis_options: { value: string; label: string }[]; checks: string[];
};
type VoucherEdit = { title: string; summary: string; note: string; edoc_no: string | null; funds_received_on: string | null; award_ids: number[] };

const SESSION_SECONDS = 30 * 60;
const HOME = "home";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(body?.error?.message ?? "요청을 처리하지 못했습니다."), { status: response.status });
  return body as T;
}
const post = <T,>(path: string, body: unknown) => api<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function cell(value: Row[string], kind: string): string {
  if (value === null || value === undefined) return "";
  return kind === "money" && typeof value === "number" ? value.toLocaleString("ko-KR") : String(value);
}
const alignOf = (kind: string) => (kind === "money" || kind === "number" || kind === "right" ? styles.num : kind === "center" ? styles.center : undefined);

function downloadCsv(name: string, banner: string, columns: Column[], rows: Row[]) {
  const quote = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const lines = [quote(banner), columns.map(item => quote(item.label)).join(","), ...rows.map(row => columns.map(item => quote(row[item.key] === null ? "" : String(row[item.key]))).join(","))];
  const url = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function PortalApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "signin" | "ready">("loading");
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => api<Me>("/api/backend/portal/me").then(result => {
    setMe(result);
    setState("ready");
    setProblem(null);
  }).catch((caught: Error & { status?: number }) => {
    setMe(null);
    setState("signin");
    setProblem(caught.status === 401 ? null : caught.message);
  }), []);
  useEffect(() => { void load(); }, [load]);

  const signOut = useCallback(async () => {
    await fetch("/api/backend/portal-session", { method: "DELETE" }).catch(() => undefined);
    setMe(null);
    setState("signin");
  }, []);

  return (
    <div className={styles.portal}>
      <div className={styles.mock} role="note">모의 시스템 · 합성자료 — 캡스톤 시연용으로 만든 가상 대학입니다. 실제 대학의 시스템이나 자료가 아닙니다.</div>
      {state === "loading" && <p className={styles.empty}>불러오는 중…</p>}
      {state === "signin" && <SignIn problem={problem} onSignedIn={load} />}
      {state === "ready" && me && <Shell key={me.user.id} me={me} onSignOut={signOut} />}
    </div>
  );
}

function SignIn({ problem, onSignedIn }: { problem: string | null; onSignedIn: () => Promise<void> }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(problem);
  useEffect(() => {
    api<{ accounts: Account[] }>("/api/backend/portal/accounts").then(result => setAccounts(result.accounts)).catch((caught: Error) => setError(caught.message));
  }, []);
  const pick = async (account: string) => {
    try {
      await api("/api/backend/portal-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account }) });
      await onSignedIn();
    } catch (caught) { setError((caught as Error).message); }
  };
  return (
    <main className={styles.signin}>
      <div className={styles.signinBox}>
        <div className={styles.signinHead}>
          <h1>머전대학교 통합정보시스템</h1>
          <p>계정을 선택해 들어갑니다</p>
        </div>
        <p className={styles.signinNote}>시연용 계정입니다. 비밀번호가 없으며 실제 로그인이 아닙니다. 계정마다 보이는 메뉴와 자료가 다릅니다.</p>
        <div className={styles.signinBody}>
          {error && <p className={styles.error}>{error}</p>}
          <div className={styles.gridWrap}>
            <table className={styles.grid}>
              <thead><tr><th>부서</th><th>성명</th><th>역할</th><th>선택</th></tr></thead>
              <tbody>
                {accounts.map(account => (
                  <tr key={account.id}>
                    <td>{account.unit || "학생"}</td><td>{account.name}</td><td>{account.role_label}</td>
                    <td className={styles.center}><button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => void pick(account.id)}>로그인</button></td>
                  </tr>
                ))}
                {!accounts.length && !error && <tr><td colSpan={4} className={styles.empty}>계정을 불러오는 중…</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}

function Shell({ me, onSignOut }: { me: Me; onSignOut: () => Promise<void> }) {
  const allItems = useMemo(() => me.menus.flatMap(group => group.items), [me.menus]);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState<string>(HOME);
  const [history, setHistory] = useState<{ list: string[]; at: number }>({ list: [HOME], at: 0 });
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries([["frequent", true], ...me.menus.map(group => [group.id, true])]));
  const [panel, setPanel] = useState<"menu" | "favorite" | "search">("menu");
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(SESSION_SECONDS);
  const [clock, setClock] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  const [jump, setJump] = useState<Jump | null>(null);

  useEffect(() => {
    const tick = () => {
      setClock(new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date()));
      setSeconds(value => Math.max(0, value - 1));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => { if (seconds === 0) void onSignOut(); }, [seconds, onSignOut]);

  const go = useCallback((id: string, record = true) => {
    if (id !== HOME) setTabs(current => (current.includes(id) ? current : [...current, id]));
    setActive(id);
    setSeconds(SESSION_SECONDS);
    if (record) setHistory(current => ({ list: [...current.list.slice(0, current.at + 1), id], at: current.at + 1 }));
  }, []);
  const openMenu = useCallback((label: string, values?: Record<string, string>, open?: string) => {
    const item = allItems.find(entry => entry.label === label);
    if (!item) return;
    setJump({ label, values, open, at: Date.now() });
    go(item.id);
  }, [allItems, go]);
  // BUDDY links here with ?open=<menu name>.
  useEffect(() => {
    const label = new URLSearchParams(window.location.search).get("open");
    if (!label) return;
    const timer = window.setTimeout(() => { window.history.replaceState(null, "", window.location.pathname); openMenu(label); }, 0);
    return () => window.clearTimeout(timer);
  }, [openMenu]);
  const step = (delta: number) => {
    const at = history.at + delta;
    if (at < 0 || at >= history.list.length) return;
    setHistory({ ...history, at });
    go(history.list[at], false);
  };
  const close = (id: string) => {
    const rest = tabs.filter(tab => tab !== id);
    setTabs(rest);
    if (active === id) setActive(rest.at(-1) ?? HOME);
  };
  const toggleFavorite = () => {
    if (active === HOME) return;
    setFavorites(current => (current.includes(active) ? current.filter(id => id !== active) : [...current, active]));
  };

  const term = query.trim();
  const found = term ? allItems.filter(item => item.label.includes(term)) : [];
  const leaf = (item: MenuItem) => (
    <button key={item.id} type="button" title={item.implemented ? undefined : "아직 만들지 않은 메뉴"}
      className={`${styles.leaf} ${active === item.id ? styles.leafActive : ""} ${item.implemented ? "" : styles.leafSoon}`} onClick={() => go(item.id)}>
      {item.label}
    </button>
  );
  const month = Number(me.today.slice(5, 7));
  // A control of the demonstration, not of the portal: everything (portal, BUDDY, conversations) back to the start.
  const resetDemo = async () => {
    if (!window.confirm("시연용 초기화입니다.\n포털 · BUDDY · AI 대화를 전부 처음 상태로 되돌립니다. 계속할까요?")) return;
    const done = await fetch("/api/backend/buddy/demo/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(response => response.ok).catch(() => false);
    if (!done) { window.alert("되돌리지 못했습니다. API 서버를 확인해 주세요."); return; }
    window.location.reload();
  };

  return (
    <>
      <header className={styles.top}>
        <div className={styles.logo}><span className={styles.logoMark} aria-hidden="true">M</span>{me.university}</div>
        <div className={styles.session}>
          <span><b>{me.user.name}[{me.user.unit || me.user.student_no}]</b> 님</span>
          <span>기준일 : <strong>{me.today}</strong></span>
          <span>현재 시간 : <strong>{clock}</strong></span>
          <span>자동로그아웃 남은시간 : <strong>{Math.floor(seconds / 60)}분 {String(seconds % 60).padStart(2, "0")}초</strong></span>
          <button type="button" className={styles.sessionButton} onClick={() => setSeconds(SESSION_SECONDS)}>연장</button>
          {me.user.role !== "STUDENT" && <a className={`${styles.sessionButton} ${styles.buddyLink}`} href="/" target="_blank" rel="noopener" title="같은 계정으로 BUDDY를 새 창에 엽니다">BUDDY 열기</a>}
          {me.user.role !== "STUDENT" && <button type="button" className={`${styles.sessionButton} ${styles.sessionButtonDark}`} title="시연용: 포털 · BUDDY · AI 대화를 처음 상태로 되돌립니다" onClick={() => void resetDemo()}>시연 초기화</button>}
          <button type="button" className={`${styles.sessionButton} ${styles.sessionButtonDark}`} onClick={() => void onSignOut()}>로그아웃</button>
        </div>
      </header>
      <div className={styles.band}>{me.service}</div>
      <div className={styles.spacer} />

      <div className={styles.body}>
        <nav className={`${styles.side} ${collapsed ? styles.sideClosed : ""}`} aria-label="메뉴">
          <div className={styles.sideTabs}>
            <button type="button" className={styles.sideTab} onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "메뉴 펼치기" : "메뉴 접기"}>{collapsed ? "▶" : "◀ 닫기"}</button>
            {!collapsed && (["menu", "favorite", "search"] as const).map(key => (
              <button key={key} type="button" className={`${styles.sideTab} ${panel === key ? styles.sideTabActive : ""}`}
                onClick={() => { setPanel(key); if (key === "search") window.setTimeout(() => searchBox.current?.focus(), 0); }}>
                {{ menu: "메뉴", favorite: "즐겨찾기", search: "검색" }[key]}
              </button>
            ))}
          </div>
          {!collapsed && <>
            <div className={styles.sideSearch}>
              <div className={styles.sideSearchTitle}>메뉴 검색<button type="button" className={styles.allMenus} onClick={() => { setQuery(""); setPanel("menu"); setOpen(Object.fromEntries([["frequent", true], ...me.menus.map(group => [group.id, true])])); }}>전체메뉴</button></div>
              <form className={styles.sideSearchRow} onSubmit={event => { event.preventDefault(); setPanel("search"); }}>
                <input ref={searchBox} aria-label="메뉴 검색어" value={query} onChange={event => { setQuery(event.target.value); setPanel(event.target.value.trim() ? "search" : "menu"); }} />
                <button type="submit" aria-label="검색">⌕</button>
              </form>
            </div>
            <div className={styles.tree}>
              {panel === "search" && (found.length ? found.map(leaf) : <p className={styles.sideEmpty}>{term ? "찾는 메뉴가 없습니다." : "메뉴 이름을 입력하세요."}</p>)}
              {panel === "favorite" && (favorites.length ? allItems.filter(item => favorites.includes(item.id)).map(leaf) : <p className={styles.sideEmpty}>즐겨찾기한 메뉴가 없습니다. 메뉴를 열고 오른쪽 위 ★를 누르세요.</p>)}
              {panel === "menu" && <>
                {me.frequent.length > 0 && <>
                  <button type="button" className={styles.group} aria-expanded={open.frequent} onClick={() => setOpen({ ...open, frequent: !open.frequent })}><span className={styles.caret}>{open.frequent ? "▾" : "▸"}</span>{month}월에 자주 쓰는 메뉴</button>
                  {open.frequent && me.frequent.map(leaf)}
                </>}
                {me.menus.map(group => (
                  <div key={group.id}>
                    <button type="button" className={styles.group} aria-expanded={open[group.id]} onClick={() => setOpen({ ...open, [group.id]: !open[group.id] })}><span className={styles.caret}>{open[group.id] ? "▾" : "▸"}</span>{group.label}</button>
                    {open[group.id] && group.items.map(leaf)}
                  </div>
                ))}
              </>}
            </div>
          </>}
        </nav>

        <section className={styles.main}>
          <div className={styles.tabbar}>
            <div className={styles.tabs} role="tablist">
              {tabs.map(id => {
                const item = allItems.find(entry => entry.id === id);
                return (
                  <div key={id} role="tab" aria-selected={active === id} className={`${styles.tab} ${active === id ? styles.tabActive : ""}`}>
                    <button type="button" className={styles.tabClose} style={{ opacity: 1 }} onClick={() => go(id)}><span>{item?.label ?? id}</span></button>
                    <button type="button" className={styles.tabClose} aria-label={`${item?.label ?? id} 닫기`} onClick={() => close(id)}>✕</button>
                  </div>
                );
              })}
            </div>
            <div className={styles.tools}>
              <button type="button" className={styles.tool} title="처음 화면" aria-label="처음 화면" onClick={() => go(HOME)}>⌂</button>
              <button type="button" className={styles.tool} title="뒤로" aria-label="뒤로" disabled={history.at === 0} onClick={() => step(-1)}>←</button>
              <button type="button" className={styles.tool} title="앞으로" aria-label="앞으로" disabled={history.at >= history.list.length - 1} onClick={() => step(1)}>→</button>
              <button type="button" className={styles.tool} title="즐겨찾기" aria-label="즐겨찾기" aria-pressed={favorites.includes(active)} disabled={active === HOME} onClick={toggleFavorite}>{favorites.includes(active) ? "★" : "☆"}</button>
              <button type="button" className={styles.tool} title="탭 닫기" aria-label="탭 닫기" disabled={active === HOME} onClick={() => close(active)}>✕</button>
            </div>
          </div>
          <div className={styles.content}>
            {active === HOME ? <Home me={me} /> : tabs.map(id => (
              <div key={id} hidden={id !== active}><ScreenView menuId={id} me={me} onOpenMenu={openMenu}
                jump={jump && allItems.find(entry => entry.label === jump.label)?.id === id ? jump : null} /></div>
            ))}
          </div>
        </section>
      </div>
      <footer className={styles.footer}>머전대학교는 캡스톤 시연을 위해 만든 가상의 대학입니다 · 표시되는 사람, 학번, 금액은 모두 만들어 낸 값입니다.</footer>
    </>
  );
}

function Home({ me }: { me: Me }) {
  return (
    <div className={styles.home}>
      <section className={styles.box}>
        <h2 className={styles.boxTitle}>공지사항</h2>
        <div className={styles.boxBody}>
          <table className={styles.grid}>
            <thead><tr><th>No</th><th>제목</th><th>작성일자</th><th>작성자</th></tr></thead>
            <tbody>{me.notices.map((notice, index) => (
              <tr key={notice.id}><td className={styles.center}>{index + 1}</td><td>{notice.title}</td><td className={styles.center}>{notice.posted_on}</td><td className={styles.center}>{notice.author}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <section className={styles.box}>
        <h2 className={styles.boxTitle}>통합정보시스템 사용 안내</h2>
        <div className={`${styles.boxBody} ${styles.manual}`}>
          <h3>머전대학교 <em>{me.service === "학생서비스" ? "학생" : "교직원"}</em>을 위한 <span>통합정보시스템</span></h3>
          <p>왼쪽 메뉴에서 업무를 고르면 탭으로 열립니다. 메뉴는 로그인한 계정의 권한에 따라 다르게 보입니다.</p>
          <ul>
            <li>조회 조건을 고르고 [조회]를 누르면 표가 바뀝니다.</li>
            <li>[엑셀]은 조회 결과 전체를 파일로 내려받습니다.</li>
            <li>회색 글씨의 메뉴는 아직 만들지 않은 메뉴입니다.</li>
            <li>BUDDY가 올린 명단은 [연계 &gt; BUDDY 연계함]에 들어옵니다. [가져오기]와 [저장]을 눌러야 원장에 반영됩니다.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}

function ScreenView({ menuId, me, jump, onOpenMenu }: { menuId: string; me: Me; jump: Jump | null; onOpenMenu: (label: string, values?: Record<string, string>, open?: string) => void }) {
  const [data, setData] = useState<ScreenData | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [voucher, setVoucher] = useState<Voucher | null>(null);
  const [inbox, setInbox] = useState<InboxItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeLink, setNoticeLink] = useState<Done["link"]>(undefined);
  const [form, setForm] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<number[]>([]);

  const fetchScreen = useCallback((conditions: Record<string, string>, page: number) => {
    const search = new URLSearchParams({ ...conditions, page: String(page) });
    return api<ScreenData>(`/api/backend/portal/screens/${menuId}?${search}`).then(result => {
      setData(result);
      setSelected([]);
      setValues(Object.fromEntries(result.filters.map(filter => [filter.key, filter.value])));
      setError(null);
    }).catch((caught: Error) => setError(caught.message));
  }, [menuId]);
  // Opens with the conditions another screen handed over (after an import or a save), otherwise with the defaults.
  const jumpAt = jump?.at ?? 0;
  const jumpRef = useRef(jump);
  useEffect(() => { jumpRef.current = jump; }, [jump]);
  useEffect(() => {
    const wanted = jumpRef.current;
    void fetchScreen(wanted?.values ?? {}, 1).then(() => {
      // A voucher made from a BUDDY draft opens right away, so the officer lands on what to check.
      if (wanted?.open) return api<Voucher>(`/api/backend/portal/resolutions/${encodeURIComponent(wanted.open)}`).then(setVoucher).catch(() => undefined);
    });
  }, [fetchScreen, jumpAt]);
  const query = (conditions: Record<string, string>, page: number) => {
    setBusy(true);
    return fetchScreen(conditions, page).finally(() => setBusy(false));
  };

  if (!data) return error ? <p className={styles.error}>{error}</p> : <p className={styles.empty}>불러오는 중…</p>;
  const pages = Math.max(1, Math.ceil(data.total / data.page_size));
  const banner = `모의 자료(합성) · ${me.university} · ${data.menu.label} · 기준일 ${me.today}`;
  const exportAll = async () => {
    try {
      const all = await api<ScreenData>(`/api/backend/portal/screens/${menuId}?${new URLSearchParams({ ...values, page: "1", size: "5000" })}`);
      downloadCsv(`모의_${data.menu.label}_${me.today}.csv`, banner, all.columns, all.rows);
    } catch (caught) { setError((caught as Error).message); }
  };
  const openDetail = async (key: string) => {
    try {
      if (data.detail_kind === "resolution") setVoucher(await api<Voucher>(`/api/backend/portal/resolutions/${encodeURIComponent(key)}`));
      else if (data.detail_kind === "inbox") setInbox(await api<InboxItem>(`/api/backend/portal/inbox/${encodeURIComponent(key)}`));
      else setAttachment(await api<Attachment>(`/api/backend/portal/edocs/${encodeURIComponent(key)}/rows`));
      setError(null);
    } catch (caught) { setError((caught as Error).message); }
  };
  // A long attachment shows its first rows; the download always carries all of them.
  const downloadAttachment = async (shown: Attachment) => {
    try {
      const full = shown.truncated ? await api<Attachment>(`/api/backend/portal/edocs/${encodeURIComponent(shown.doc_no)}/rows?all=true`) : shown;
      downloadCsv(`모의_${shown.file_name.replace(/\.xlsx$/, "")}.csv`, `모의 자료(합성) · ${shown.title}`, full.columns, full.rows);
    } catch (caught) { setError((caught as Error).message); }
  };
  const code = `sch_${data.menu.id.replace(/\D/g, "").padStart(4, "0")}0_u`;
  // Every write is a button a person presses, confirmed first; the API checks the role again.
  const finish = async (work: Promise<Done>) => {
    setBusy(true);
    try {
      const done = await work;
      setInbox(null);
      setError(null);
      setNotice(done.message);
      setNoticeLink(done.link);
      if (done.next_menu === data.menu.label) await fetchScreen(done.values ?? values, 1);
      else {
        await fetchScreen(values, 1);
        if (done.next_menu) onOpenMenu(done.next_menu, done.values, done.open);
      }
    } catch (caught) { setNotice(null); setError((caught as Error).message); } finally { setBusy(false); }
  };
  // No row ticked means every row of the query (일괄); ticked rows mean only those (선택).
  const runAction = (action: ScreenAction) => {
    const scope = selected.length ? `선택한 ${selected.length.toLocaleString("ko-KR")}건` : data.selectable ? `조회된 ${data.total.toLocaleString("ko-KR")}건 전체` : "";
    if (action.confirm && !window.confirm(scope ? `${scope}: ${action.confirm}` : action.confirm)) return;
    void finish(post<Done>(`/api/backend/portal/screens/${menuId}/actions/${action.key}`, { values: { ...values, ...(selected.length ? { _selected: selected.join(",") } : {}) } }));
  };
  // The voucher: save and submit are the officer's own buttons; each asks first and the API checks the role again.
  const voucherCall = async (path: string, body: unknown, ask?: string) => {
    if (!voucher || (ask && !window.confirm(ask))) return;
    setBusy(true);
    try {
      const done = await post<Done>(`/api/backend/portal/resolutions/${encodeURIComponent(voucher.id)}/${path}`, body);
      setError(null);
      setNotice(done.message);
      setVoucher(done.id ? await api<Voucher>(`/api/backend/portal/resolutions/${encodeURIComponent(done.id)}`) : null);
      await fetchScreen(values, data.page);
    } catch (caught) { setNotice(null); setError((caught as Error).message); } finally { setBusy(false); }
  };
  const submitForm = (spec: ScreenForm) => (!spec.confirm || window.confirm(spec.confirm)) && void finish(post<Done>(`/api/backend/portal/screens/${menuId}/actions/${spec.action}`, { values: form }).then(done => { setForm({}); return done; }));
  const importInbox = (item: InboxItem) => {
    if (!window.confirm(item.kind === "SETTINGS_DRAFT"
      ? `${item.row_count.toLocaleString("ko-KR")}줄을 ${item.scholarship} 화면으로 가져옵니다. 그 화면에서 저장하기 전에는 설정이 바뀌지 않습니다.`
      : item.kind === "RESOLUTION_DRAFT"
      ? `${item.row_count.toLocaleString("ko-KR")}명의 지출결의서를 '작성중'으로 만듭니다. 상신하기 전에는 결재와 재무팀으로 넘어가지 않습니다.`
      : `${item.row_count.toLocaleString("ko-KR")}건을 장학생 생성 화면으로 가져옵니다. 저장하기 전에는 원장이 바뀌지 않습니다.`)) return;
    void finish(post<Done>(`/api/backend/portal/inbox/${item.id}/import`, {}));
  };
  const returnInbox = (item: InboxItem) => {
    const reason = window.prompt("돌려보내는 사유를 적어 주세요.")?.trim();
    if (reason) void finish(post<Done>(`/api/backend/portal/inbox/${item.id}/return`, { reason }));
  };
  const inboxColumns: Column[] = [
    { key: "student_no", label: "학번", kind: "text" }, { key: "name", label: "성명", kind: "text" }, { key: "dept", label: "학과", kind: "text" },
    { key: "amount", label: "금액", kind: "money" }, { key: "pay_type", label: "지급구분", kind: "text" }, { key: "problem", label: "확인 결과", kind: "text" },
  ];

  return (
    <div>
      <p className={styles.path}>{me.service} &gt; {data.menu.group} &gt; {data.menu.label}</p>
      <h2 className={styles.crumb}>{data.menu.label}({code}){data.implemented && !data.writable && <span className={styles.readonly}>조회 전용</span>}</h2>
      {!data.implemented ? (
        <div className={styles.soon}><strong>준비 중인 메뉴입니다</strong>이 화면은 다음 구현 단계에서 만듭니다.</div>
      ) : <>
        <form className={styles.conditions} onSubmit={event => { event.preventDefault(); setAttachment(null); setVoucher(null); setInbox(null); setNotice(null); setNoticeLink(undefined); void query(values, 1); }}>
          {data.filters.map(filter => (
            <div key={filter.key} className={styles.condition}>
              <label htmlFor={`${menuId}-${filter.key}`}>{filter.label}</label>
              {filter.type === "select"
                ? <select id={`${menuId}-${filter.key}`} value={values[filter.key] ?? ""} onChange={event => setValues({ ...values, [filter.key]: event.target.value })}>{filter.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                : <input id={`${menuId}-${filter.key}`} value={values[filter.key] ?? ""} inputMode="numeric" maxLength={8} onChange={event => setValues({ ...values, [filter.key]: event.target.value })} />}
            </div>
          ))}
          <div className={styles.actions}>
            <button type="submit" className={styles.btn} disabled={busy}>⌕ 조회</button>
            {data.actions?.map(action => (
              <button key={action.key} type="button" className={`${styles.btn} ${action.primary ? styles.btnPrimary : ""}`} disabled={busy} onClick={() => runAction(action)}>{action.label}{data.selectable && (selected.length ? ` (선택 ${selected.length})` : " (전체)")}</button>
            ))}
          </div>
        </form>
        {error && <p className={styles.error}>{error}</p>}
        {notice && <p className={styles.notice} role="status">{notice}{noticeLink && <> <a href={noticeLink.href} target="_blank" rel="noopener">{noticeLink.label} ↗</a></>}</p>}
        {data.guide && <p className={styles.guide}>{data.guide}</p>}
        {data.form && (
          <form className={styles.entry} aria-label={data.form.title} onSubmit={event => { event.preventDefault(); submitForm(data.form!); }}>
            <strong>{data.form.title}</strong>
            {data.form.fields.map(field => {
              const choices = field.options?.filter(option => !field.depends_on || option.when === form[field.depends_on]) ?? [];
              return (
                <label key={field.key}>{field.label}
                  {field.type === "select"
                    ? <select value={form[field.key] ?? ""} onChange={event => setForm({ ...form, [field.key]: event.target.value, ...(data.form!.fields.some(other => other.depends_on === field.key) ? Object.fromEntries(data.form!.fields.filter(other => other.depends_on === field.key).map(other => [other.key, ""])) : {}) })}>
                        <option value="">선택</option>{choices.map(option => <option key={`${option.when ?? ""}${option.value}`} value={option.value}>{option.label}</option>)}
                      </select>
                    : <input value={form[field.key] ?? ""} maxLength={40} onChange={event => setForm({ ...form, [field.key]: event.target.value })} />}
                </label>
              );
            })}
            <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy || data.form.fields.some(field => !form[field.key]?.trim())}>{data.form.submit}</button>
            <small>{data.form.note}</small>
          </form>
        )}
        <div className={styles.gridBar}>
          <span className={styles.listTitle}>{data.list_title ?? `${data.menu.label} 리스트`}{data.summary.slice(1).map(item => <span key={item.label}> · {item.label} <strong>{item.value}</strong></span>)}</span>
          <span className={styles.pager}>
            <button type="button" className={styles.btn} disabled={busy || !data.total} onClick={() => void exportAll()}>엑셀</button>
            총 <strong>{data.total.toLocaleString("ko-KR")}</strong> 건
            <button type="button" className={styles.btn} disabled={busy || data.page <= 1} onClick={() => void query(values, data.page - 1)}>이전</button>
            {data.page} / {pages}
            <button type="button" className={styles.btn} disabled={busy || data.page >= pages} onClick={() => void query(values, data.page + 1)}>다음</button>
          </span>
        </div>
        <Grid columns={data.columns} rows={data.rows} offset={(data.page - 1) * data.page_size} detailLabel={data.detail_label} onDetail={key => void openDetail(key)}
          selected={data.selectable ? selected : undefined} onSelect={setSelected} />
        {attachment && (
          <section className={styles.attach} aria-label="첨부 파일">
            <div className={styles.attachHead}>
              {attachment.file_name}<small>{attachment.sender} · {attachment.doc_no}{attachment.hint && ` · 장학금: ${attachment.hint}`} · {attachment.summary.map(item => `${item.label} ${item.value}`).join(" · ")}</small>
              <button type="button" className={styles.btn} onClick={() => void downloadAttachment(attachment)}>내려받기</button>
              <button type="button" className={styles.btn} style={{ marginLeft: 0 }} onClick={() => setAttachment(null)}>닫기</button>
            </div>
            <div className={styles.attachBody}><Grid columns={attachment.columns} rows={attachment.rows} offset={0} hideRowNo /></div>
            {attachment.truncated && <p className={styles.more}>앞 {attachment.rows.length.toLocaleString("ko-KR")}행만 보입니다. [내려받기]는 전체 {attachment.total.toLocaleString("ko-KR")}행을 받습니다.</p>}
          </section>
        )}
        {inbox && (
          <section className={styles.attach} aria-label="연계함 항목">
            <div className={styles.attachHead}>
              {inbox.file_name}<small>{inbox.unit} {inbox.sender} · {inbox.term} · {inbox.scholarship} · {inbox.row_count.toLocaleString("ko-KR")}건 · {inbox.total_amount.toLocaleString("ko-KR")}원{inbox.kind === "RESOLUTION_DRAFT" && ` · 적요: ${inbox.summary} · 근거 공문: ${inbox.edoc_no || "없음"}`}{inbox.status === "PENDING" && ` · 확인 필요 ${inbox.problems}건`}{inbox.note && ` · 사유: ${inbox.note}`}</small>
              {inbox.status === "PENDING" && data.writable && <>
                <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy} onClick={() => importInbox(inbox)}>가져오기</button>
                <button type="button" className={styles.btn} style={{ marginLeft: 0 }} disabled={busy} onClick={() => returnInbox(inbox)}>돌려보내기</button>
              </>}
              <button type="button" className={styles.btn} style={inbox.status === "PENDING" && data.writable ? { marginLeft: 0 } : undefined} onClick={() => setInbox(null)}>닫기</button>
            </div>
            <div className={styles.attachBody}><Grid columns={inbox.columns ?? inboxColumns} rows={inbox.rows.map(row => ({ ...row, problem: row.problem || (inbox.status === "PENDING" ? "정상" : "") }))} offset={0} /></div>
          </section>
        )}
        {data.subs?.map(sub => (
          <section key={sub.title} className={styles.attach} aria-label={sub.title}>
            <div className={styles.attachHead}>{sub.title}</div>
            <div className={styles.attachBody}><Grid columns={sub.columns} rows={sub.rows} offset={0} hideRowNo /></div>
          </section>
        ))}
        {voucher && <VoucherForm key={`${voucher.id}:${voucher.status}:${voucher.amount}:${voucher.edoc_no}:${voucher.summary}:${voucher.note}:${voucher.funds_received_on}`} voucher={voucher} busy={busy}
          banner={`모의 자료(합성) · ${me.university} · 지출결의서 ${voucher.id}`} onClose={() => setVoucher(null)}
          onSave={body => void voucherCall("save", body)}
          onSubmit={() => void voucherCall("submit", {}, `${voucher.id} 지출결의서를 상신합니다. 상신하면 고칠 수 없고 팀장 결재 후 재무팀으로 넘어갑니다.`)}
          onCancel={() => void voucherCall("cancel", {}, `${voucher.id} 작성을 취소합니다. 대상자는 일괄등록 상태로 남습니다.`)} />}
      </>}
    </div>
  );
}

function Grid({ columns, rows, offset, detailLabel, onDetail, hideRowNo, selected, onSelect }: {
  columns: Column[]; rows: Row[]; offset: number; detailLabel?: string; onDetail?: (key: string) => void; hideRowNo?: boolean;
  /** Ticked row ids (`_id`). Leave out for a grid without checkboxes. */
  selected?: number[]; onSelect?: (ids: number[]) => void;
}) {
  const ids = rows.map(row => Number(row._id));
  const all = selected !== undefined && ids.length > 0 && ids.every(id => selected.includes(id));
  return (
    <div className={styles.gridWrap}>
      <table className={styles.grid}>
        <thead><tr>
          {selected && <th style={{ width: 34 }}><input type="checkbox" aria-label="이 쪽 전체 선택" checked={all} onChange={() => onSelect?.(all ? selected.filter(id => !ids.includes(id)) : [...new Set([...selected, ...ids])])} /></th>}
          {!hideRowNo && <th>No</th>}{columns.map(item => <th key={item.key}>{item.label}</th>)}{detailLabel && <th style={{ minWidth: 76 }}>{detailLabel}</th>}
        </tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {selected && <td className={styles.center}><input type="checkbox" aria-label={`${row.student_no ?? index + 1} 선택`} checked={selected.includes(Number(row._id))}
                onChange={event => onSelect?.(event.target.checked ? [...selected, Number(row._id)] : selected.filter(id => id !== Number(row._id)))} /></td>}
              {!hideRowNo && <td className={styles.rowNo}>{offset + index + 1}</td>}
              {columns.map(item => <td key={item.key} className={alignOf(item.kind)}>{cell(row[item.key], item.kind)}</td>)}
              {detailLabel && <td className={styles.center}>{row._detail ? <button type="button" className={styles.link} onClick={() => onDetail?.(String(row._detail))}>열기</button> : ""}</td>}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={columns.length + 3} className={styles.empty}>조회된 자료가 없습니다.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/*
 * 지출결의서. Laid out as the paper form: fund box and approval boxes on top, a "구분 | 내역" table, the closing
 * line with the drafter. The payee block of a purchase voucher (address, business number) is replaced by the list
 * of students. While it is 작성중 the officer can edit it, drop payees, save, and send it up (상신).
 */
function VoucherForm({ voucher, banner, busy, onClose, onSave, onSubmit, onCancel }: {
  voucher: Voucher; banner: string; busy: boolean; onClose: () => void; onSave: (body: VoucherEdit) => void; onSubmit: () => void; onCancel: () => void;
}) {
  const money = (value: number) => value.toLocaleString("ko-KR");
  const allIds = voucher.payees.map(row => Number(row.id));
  const [title, setTitle] = useState(voucher.title);
  const [summary, setSummary] = useState(voucher.summary);
  const [note, setNote] = useState(voucher.note);
  const [edoc, setEdoc] = useState(voucher.edoc_no);
  const [funds, setFunds] = useState(voucher.funds_received_on);
  const [kept, setKept] = useState<number[]>(allIds);
  const edit = voucher.editable;
  const dirty = title !== voucher.title || summary !== voucher.summary || note !== voucher.note || edoc !== voucher.edoc_no || funds !== voucher.funds_received_on || kept.length !== allIds.length;
  const keptRows = voucher.payees.filter(row => kept.includes(Number(row.id)));
  const amount = keptRows.reduce((sum, row) => sum + Number(row.amount), 0);
  const payeeColumns: Column[] = [
    { key: "target", label: "입금처구분", kind: "center" }, { key: "bank", label: "은행명", kind: "text" }, { key: "account", label: "계좌/카드번호", kind: "center" },
    { key: "holder", label: "예금주", kind: "text" }, { key: "amount", label: "입금액", kind: "money" }, { key: "memo", label: "메모", kind: "text" },
    { key: "name", label: "지출처", kind: "text" }, { key: "used_on", label: "사용일자", kind: "center" },
  ];
  const save = () => onSave({ title, summary, note, edoc_no: edoc || null, funds_received_on: funds || null, award_ids: kept });
  return (
    <section className={styles.voucher} aria-label="지출결의서">
      <div className={styles.attachHead}>
        지출결의서<small>{voucher.id} · {voucher.status}{voucher.from_buddy && " · BUDDY 초안"}</small>
        {edit && <>
          <button type="button" className={styles.btn} disabled={busy || !dirty || !kept.length || !title.trim() || !summary.trim()} onClick={save}>저장</button>
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} style={{ marginLeft: 0 }} disabled={busy || dirty || voucher.checks.length > 0} title={dirty ? "먼저 저장해 주세요" : undefined} onClick={onSubmit}>상신</button>
          {voucher.cancellable && <button type="button" className={styles.btn} style={{ marginLeft: 0 }} disabled={busy} onClick={onCancel}>작성 취소</button>}
        </>}
        <button type="button" className={styles.btn} style={edit ? { marginLeft: 0 } : undefined} onClick={() => downloadCsv(`모의_지출결의_${voucher.id}_대상자.csv`, banner, payeeColumns, voucher.payees)}>대상자 내려받기</button>
        <button type="button" className={styles.btn} style={{ marginLeft: 0 }} onClick={onClose}>닫기</button>
      </div>
      <div className={styles.voucherBody}>
        <div className={styles.paper}>
          <div className={styles.voucherTop}>
            <div className={styles.fund}><span>{voucher.accounting}</span><span>{voucher.fund}</span></div>
            <h3>지 출 결 의 서</h3>
            <table className={styles.sign}>
              <tbody>
                <tr><th rowSpan={2}>결<br />재</th>{voucher.approvals.map(item => <th key={item.role}>{item.role}</th>)}</tr>
                <tr>{voucher.approvals.map(item => <td key={item.role}><b>{item.state}</b><span>{item.state ? item.name : ""}</span></td>)}</tr>
              </tbody>
            </table>
          </div>
          <table className={styles.form}>
            <thead><tr><th>구 분</th><th colSpan={3}>내 역</th></tr></thead>
            <tbody>
              <tr><th>결의번호</th><td>{voucher.id}</td><th>결의일자</th><td>{voucher.drafted_on}</td></tr>
              <tr><th>신청자</th><td>{voucher.drafter}</td><th>결의부서</th><td>{voucher.unit}</td></tr>
              <tr><th>사 업</th><td>{voucher.program}</td><th>회계구분</th><td>{voucher.fund}</td></tr>
              <tr><th>결의제목</th><td colSpan={3}>{edit ? <input className={styles.formInput} aria-label="결의제목" value={title} maxLength={60} onChange={event => setTitle(event.target.value)} /> : voucher.title}</td></tr>
              <tr><th>결의과목</th><td>(항) {voucher.account.hang} &gt; (목) {voucher.account.mok}</td><th>학년도/학기</th><td>{voucher.term}</td></tr>
              <tr><th>적 요</th><td colSpan={3}>{edit ? <input className={styles.formInput} aria-label="적요" value={summary} maxLength={120} onChange={event => setSummary(event.target.value)} /> : voucher.summary}</td></tr>
              <tr><th>결의금액</th><td className={styles.amount}>{edit && dirty ? <>₩{money(amount)} <span>(저장하면 한글 금액이 바뀝니다)</span></> : <>{voucher.amount_korean} <span>(₩{money(voucher.amount)})</span></>}</td><th>지급 인원</th><td>{money(edit ? kept.length : voucher.headcount)}명</td></tr>
              <tr><th>지급구분</th><td colSpan={3}>{voucher.pay_types.map(item => `${item.label} ${money(item.count)}명 ${money(item.amount)}원`).join("   /   ")}</td></tr>
              <tr><th>장학금 입금일</th><td>{edit ? <input className={styles.formInput} style={{ width: 150 }} type="date" aria-label="장학금 입금일" value={funds} onChange={event => setFunds(event.target.value)} /> : voucher.funds_received_on || "-"}</td><th>지급 기한</th><td>{voucher.deadline ? `${voucher.deadline} (입금 후 3주)` : "-"}</td></tr>
              <tr><th>근거 공문</th><td colSpan={3}>{edit
                ? <select className={styles.formInput} aria-label="근거 공문" value={edoc} onChange={event => setEdoc(event.target.value)}><option value="">첨부 안 함</option>{voucher.basis_options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                : voucher.basis.doc_no ? `${voucher.basis.doc_no}  ${voucher.basis.title} (${voucher.basis.dated_on}) · ${voucher.basis.status}` : "첨부된 공문이 없습니다."}</td></tr>
              <tr><th>비 고</th><td colSpan={3}>{edit ? <textarea className={styles.formInput} aria-label="비고" rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} /> : voucher.note || "-"}</td></tr>
            </tbody>
          </table>
          <table className={styles.form}>
            <thead><tr><th>예산부서</th><th>계정과목</th><th>세목</th><th>예산액</th><th>금회집행액</th><th>집행누계액</th><th>예산잔액</th></tr></thead>
            <tbody>
              <tr><td>{voucher.budget.unit}</td><td>{voucher.budget.account}</td><td>{voucher.budget.item}</td>
                <td className={styles.right}>{voucher.budget.amount === null ? "-" : money(voucher.budget.amount)}</td><td className={styles.right}>{money(voucher.budget.this)}</td>
                <td className={styles.right}>{money(voucher.budget.spent)}</td><td className={styles.right}>{voucher.budget.left === null ? "-" : money(voucher.budget.left)}</td></tr>
            </tbody>
          </table>
          <table className={styles.form}>
            <thead>
              <tr><th colSpan={3}>차 변</th><th colSpan={3}>대 변</th></tr>
              <tr><th>세목</th><th>금액</th><th>비고</th><th>세목</th><th>금액</th><th>비고</th></tr>
            </thead>
            <tbody>
              {voucher.entries.credit.map((credit, index) => {
                const debit = voucher.entries.debit[index];
                return (
                  <tr key={index}>
                    <td>{debit?.item ?? ""}</td><td className={styles.right}>{debit ? money(debit.amount) : ""}</td><td>{debit?.note ?? ""}</td>
                    <td>{credit.item}</td><td className={styles.right}>{money(credit.amount)}</td><td>{credit.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className={styles.closing}>
            <p>위 금액의 지출을 결의합니다.</p>
            <p>{voucher.drafted_on.replace(/^(\d+)-(\d+)-(\d+)$/, "$1년 $2월 $3일")}</p>
            <dl><dt>소속</dt><dd>{voucher.unit}</dd><dt>성명</dt><dd>{voucher.drafter} <span>(인)</span></dd></dl>
          </div>
        </div>
        {edit && (
          <div className={voucher.checks.length ? styles.checksBad : styles.checksOk} role="status">
            {voucher.checks.length ? <><strong>상신 전에 해결할 것</strong>{voucher.checks.map(check => <span key={check}>· {check}</span>)}</> : <strong>상신할 수 있습니다. 상신하면 팀장 결재 후 재무팀에서 확인합니다.</strong>}
          </div>
        )}
        <p className={styles.listTitle} style={{ margin: "12px 0 4px" }}>입금처 명세 · 총 <strong>{money(edit ? kept.length : voucher.headcount)}</strong> 명{edit && " · 체크를 풀고 저장하면 이 결의에서 빠집니다"}</p>
        <div className={styles.attachBody}>
          <Grid columns={payeeColumns} rows={voucher.payees.map(row => ({ ...row, _id: row.id }))} offset={0} selected={edit ? kept : undefined} onSelect={setKept} />
        </div>
      </div>
    </section>
  );
}
