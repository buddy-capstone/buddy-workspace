import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
  const apiProcess = start('uv', ['run', '--project', 'apps/api', 'uvicorn', 'app.main:app', '--app-dir', 'apps/api', '--host', '127.0.0.1', '--port', '8107'], { APP_ENV: 'test', DATA_MODE: 'synthetic' });
  await ready(`${api}/health`, apiProcess);
  const webProcess = start('pnpm', ['--dir', 'apps/web', 'start', '--hostname', '127.0.0.1', '--port', '3107'], { API_INTERNAL_BASE_URL: api });
  await ready(web, webProcess);
  const page = await (await fetch(web)).text();
  assert.ok(page.includes('BUDDY 문서·업무 워크스페이스'));
  assert.ok(page.includes('업무 공간을 불러오는 중'));
  const health = await fetch(`${web}/api/backend/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  const preview = await fetch(`${web}/api/backend/work-profile-preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'intake', documents: ['application'], ai_mode: 'metadata_only' }),
  });
  assert.equal(preview.status, 200);
  const result = await preview.json();
  assert.equal(result.data_mode, 'synthetic');
  assert.deepEqual(result.missing_documents, ['enrollment', 'transcript']);
  assert.ok(result.organization_name.includes('가상 대학'));
  const rejected = await fetch(`${web}/api/backend/work-profile-preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'intake', documents: ['student-record'], ai_mode: 'full_access' }),
  });
  assert.equal(rejected.status, 422);
  const malformed = await fetch(`${web}/api/backend/work-profile-preview`, { method: 'POST', body: '{' });
  assert.equal(malformed.status, 400);
  const oversized = await fetch(`${web}/api/backend/work-profile-preview`, { method: 'POST', body: 'x'.repeat(5000) });
  assert.equal(oversized.status, 413);
  stop(apiProcess);
  await new Promise(resolve => apiProcess.exitCode !== null ? resolve() : apiProcess.once('exit', resolve));
  const unavailable = await fetch(`${web}/api/backend/health`);
  assert.equal(unavailable.status, 502);
  assert.ok(!(await unavailable.text()).includes('8107'));
  console.log('PASS web → Next.js proxy → FastAPI: health, synthetic preview, validation, malformed/oversized requests, unavailable upstream.');
} finally {
  for (const child of children.reverse()) stop(child);
}
