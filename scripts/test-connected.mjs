import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const children = [];
function start(command, args, env = {}) {
  const windowsPnpm = process.platform === 'win32' && command === 'pnpm';
  const child = spawn(windowsPnpm ? 'cmd.exe' : command,
    windowsPnpm ? ['/d', '/s', '/c', 'pnpm.cmd', ...args] : args,
    { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true, detached: process.platform !== 'win32' });
  child.on('error', error => console.error(`Server start failed: ${error.message}`));
  children.push(child);
  return child;
}
function stop(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
}
async function ready(url, child) {
  for (let attempt = 0; attempt < 90; attempt++) {
    if (child.exitCode !== null) throw new Error(`Server exited before ready: ${child.exitCode}`);
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch { /* Poll only the isolated test servers. */ }
    await delay(500);
  }
  throw new Error(`Server did not become ready: ${url}`);
}
const web = 'http://127.0.0.1:3107';
const api = 'http://127.0.0.1:8107';
// Avoid testing an unrelated process if a test port is already occupied.
for (const url of [web, api]) {
  let reachable = false;
  try { await fetch(url, { signal: AbortSignal.timeout(500) }); reachable = true; } catch { /* available */ }
  assert.equal(reachable, false, `Test port already in use: ${url}`);
}
try {
  // A throwaway copy of the synthetic demo database, so the test never touches the one in use.
  const demoDb = join(mkdtempSync(join(tmpdir(), 'buddy-connected-')), 'demo.sqlite3');
  const built = spawnSync('uv', ['run', '--directory', 'apps/api', 'python', '-c', 'import sys, pathlib; from app.demo import generate; generate.build(pathlib.Path(sys.argv[1]))', demoDb], { cwd: root, stdio: 'inherit', windowsHide: true });
  assert.equal(built.status, 0, 'Demo database build failed');
  const apiProcess = start('uv', ['run', '--project', 'apps/api', 'python', '-m', 'uvicorn', 'app.main:app', '--app-dir', 'apps/api', '--host', '127.0.0.1', '--port', '8107'], { APP_ENV: 'test', DATA_MODE: 'synthetic', BUDDY_DEMO_DB: demoDb });
  await ready(`${api}/health`, apiProcess);
  const webProcess = start('pnpm', ['--dir', 'apps/web', 'start', '--hostname', '127.0.0.1', '--port', '3107'], { API_INTERNAL_BASE_URL: api });
  await ready(web, webProcess);
  const page = await (await fetch(web)).text();
  assert.ok(page.includes('BUDDY 문서·업무 워크스페이스'));
  assert.ok(page.includes('업무 공간을 불러오는 중'));
  const health = await fetch(`${web}/api/backend/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  // Mock portal through the web proxy: account cookie, role menus, server-side refusal.
  assert.ok((await (await fetch(`${web}/portal`)).text()).includes('모의 시스템'));
  const accounts = await (await fetch(`${web}/api/backend/portal/accounts`)).json();
  assert.equal(accounts.accounts.length, 13);
  assert.equal((await fetch(`${web}/api/backend/portal/me`)).status, 401);
  const signIn = account => fetch(`${web}/api/backend/portal-session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account }) });
  assert.equal((await signIn('U-NOBODY')).status, 401);
  assert.equal((await signIn('../me')).status, 400);
  const officer = await signIn('U-OFFICER');
  assert.equal(officer.status, 200);
  const cookie = officer.headers.get('set-cookie').split(';')[0];
  assert.ok(/HttpOnly/i.test(officer.headers.get('set-cookie')));
  const me = await (await fetch(`${web}/api/backend/portal/me`, { headers: { cookie } })).json();
  assert.equal(me.university, '머전대학교');
  const ledger = me.menus.flatMap(group => group.items).find(item => item.label === '학기별 지급 내역');
  const screen = await (await fetch(`${web}/api/backend/portal/screens/${ledger.id}?size=10`, { headers: { cookie } })).json();
  assert.equal(screen.rows.length, 10);
  // Link layer and the regional screening through the web proxy.
  const screening = await fetch(`${web}/api/backend/buddy/regional/run`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ source: 'link' }) });
  assert.equal(screening.status, 200);
  const screened = await screening.json();
  const summary = screened.summary;
  assert.deepEqual([summary.qualified, summary.funded, summary.tie, summary.payable], [71, 45, 2, 46]);
  // Step 5: BUDDY puts the roster in the portal's inbox; a person imports, saves and registers it in the portal.
  const rows = screened.rows.filter(row => row.status === 'FUNDED').map(row => ({ student_no: row.student_no, amount: row.amount, pay_type: 'TUITION_WAIVER' }));
  const put = key => fetch(`${web}/api/backend/link/inbox`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) }, body: JSON.stringify({ kind: 'AWARD_ROSTER', term: screened.term, scholarship_code: screened.scholarship.code, rows }) });
  assert.equal((await put('')).status, 422);
  const first = await put('connected-test-0001');
  assert.equal(first.status, 201);
  const item = (await first.json()).item;
  assert.equal((await (await put('connected-test-0001')).json()).created, false);
  const press = (path, body = {}, as = cookie, site = 'same-origin') => fetch(`${web}/api/backend/portal/${path}`, { method: 'POST', headers: { cookie: as, 'Content-Type': 'application/json', 'sec-fetch-site': site }, body: JSON.stringify(body) });
  assert.equal((await press(`inbox/${item.id}/import`, {}, cookie, 'cross-site')).status, 403);
  assert.equal((await press(`inbox/${item.id}/import`)).status, 200);
  const menuOf = label => me.menus.flatMap(group => group.items).find(entry => entry.label === label).id;
  const values = { term: screened.term, code: screened.scholarship.code };
  assert.equal((await (await press(`screens/${menuOf('장학생 생성')}/actions/save`, { values })).json()).saved, 45);
  assert.equal((await (await press(`screens/${menuOf('일괄 등록')}/actions/register`, { values })).json()).registered, 45);
  assert.equal((await (await fetch(`${web}/api/backend/link/inbox`, { headers: { cookie } })).json()).items[0].status, 'IMPORTED');
  assert.equal((await (await fetch(`${web}/api/backend/link/status`, { headers: { cookie } })).json()).interfaces.length, 9);
  const admin = (await signIn('U-IT')).headers.get('set-cookie').split(';')[0];
  const refused = await fetch(`${web}/api/backend/portal/screens/${ledger.id}`, { headers: { cookie: admin } });
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).error.code, 'MENU_NOT_ALLOWED');
  assert.equal((await fetch(`${web}/api/backend/link/tuition-aid`, { headers: { cookie: admin } })).status, 403);
  // The computing centre adds a staff account; it signs in at once.
  const adminMe = await (await fetch(`${web}/api/backend/portal/me`, { headers: { cookie: admin } })).json();
  const made = await (await press(`screens/${adminMe.menus[0].items[0].id}/actions/create`, { values: { name: '강다온', unit: 'SCH', role: 'SCHOLARSHIP_OFFICER' } }, admin)).json();
  assert.equal((await signIn(made.account)).status, 200);
  // Steps 7 and 8: the workspace lives in the database, a student's account entry reaches BUDDY through the change feed.
  const buddy = (path, body, as = cookie) => fetch(`${web}/api/backend/buddy/${path}`, body === undefined ? { headers: { cookie: as } }
    : { method: 'POST', headers: { cookie: as, 'Content-Type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  assert.equal((await (await buddy('workspace')).json()).seeded, false);
  assert.equal((await (await buddy('workspace', { changes: { works: [{ id: 'work-connected', title: '연결 확인' }] }, seeded: true })).json()).saved, 1);
  const manager = (await signIn('U-MANAGER')).headers.get('set-cookie').split(';')[0];
  assert.equal((await (await buddy('workspace', undefined, manager)).json()).records.works[0].id, 'work-connected');
  const student = (await signIn('U-STUDENT')).headers.get('set-cookie').split(';')[0];
  assert.equal((await buddy('workspace', undefined, student)).status, 403);
  assert.equal((await (await buddy('accounts')).json()).total, 108);
  const studentMe = await (await fetch(`${web}/api/backend/portal/me`, { headers: { cookie: student } })).json();
  const accountMenu = studentMe.menus.flatMap(group => group.items).find(entry => entry.label === '계좌 등록').id;
  assert.equal((await press(`screens/${accountMenu}/actions/save`, { values: { bank: '머전은행', account: '110-2345-67890' } }, student)).status, 200);
  const feed = await (await fetch(`${web}/api/backend/link/events?after=4`, { headers: { cookie } })).json();
  assert.equal(feed.events.at(-1).kind, 'ACCOUNT_REGISTERED');
  const tracked = await (await buddy('accounts')).text();
  assert.equal(JSON.parse(tracked).total, 107);
  assert.ok(!tracked.includes('7890'));
  const todo = (await (await buddy('today')).json()).items;
  assert.deepEqual(todo.filter(entry => entry.tone === 'must').map(entry => entry.key), ['deadline', 'roster', 'recheck', 'allocation']);
  assert.equal(todo.find(entry => entry.key === 'tie').tone, 'done');
  stop(apiProcess);
  await new Promise(resolve => apiProcess.exitCode !== null ? resolve() : apiProcess.once('exit', resolve));
  const unavailable = await fetch(`${web}/api/backend/health`);
  assert.equal(unavailable.status, 502);
  assert.ok(!(await unavailable.text()).includes('8107'));
  console.log('PASS web → Next.js proxy → FastAPI: health, mock portal (account, menus, refusal), link reads, regional screening, inbox to ledger by a person, new staff account, workspace records, change feed, unavailable upstream.');
} finally {
  for (const child of children.reverse()) stop(child);
}
