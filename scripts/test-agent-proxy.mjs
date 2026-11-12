// Runs the actual TypeScript route via transpilation; no Next server or model.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
let ts;
try { ts = require(process.env.BUDDY_TEST_TYPESCRIPT ?? '../apps/web/node_modules/typescript'); }
catch { throw new Error('Install the locked web dependencies or set BUDDY_TEST_TYPESCRIPT to a TypeScript module directory.'); }
const root = new URL('../', import.meta.url);
const files = [
  'apps/web/src/lib/agent-contract.ts', 'apps/web/src/lib/agent-server.ts',
  'apps/web/src/app/api/backend/agent/route.ts',
  'apps/web/src/components/scholarship/ollama-agent.tsx',
  'apps/web/src/components/ollama-chat.tsx',
  'apps/web/src/components/assistant-view.tsx',
  'apps/web/src/app/agent/page.tsx',
];
for (const file of files) {
  const source = await readFile(new URL(file, root), 'utf8');
  const result = ts.transpileModule(source, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true });
  const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, `${file}: ${errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('\n')}`);
}

const env = { BUDDY_AGENT_ENABLED: 'true', BUDDY_AGENT_TOKEN: 'a'.repeat(64) };
let fetches = 0;
let lastFetch;
const fetch = async (url, options) => { fetches++; lastFetch = { url: String(url), ...options }; return Response.json({ ready: true, model: 'local-model' }); };
function load(source, modules = {}) {
  const module = { exports: {} };
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(js, { exports: module.exports, module, require: name => name === 'server-only' ? {} : modules[name], process: { env }, Response, Request, URL, AbortSignal, TextDecoder, Uint8Array, Error, fetch });
  return module.exports;
}
const server = load(await readFile(new URL('apps/web/src/lib/agent-server.ts', root), 'utf8'));
const route = load(await readFile(new URL('apps/web/src/app/api/backend/agent/route.ts', root), 'utf8'), { '@/lib/agent-server': server });
const post = body => new Request('http://127.0.0.1:3000/api/backend/agent', { method: 'POST', headers: { origin: 'http://127.0.0.1:3000', 'content-type': 'application/json' }, body: JSON.stringify(body) });

assert.equal((await route.GET(new Request('http://127.0.0.1:3000/api/backend/agent'))).status, 200);
assert.equal(lastFetch.headers['X-Buddy-Agent-Token'], env.BUDDY_AGENT_TOKEN);
assert.equal(lastFetch.redirect, 'error');
assert.equal((await route.GET(new Request('https://public.example/api/backend/agent'))).status, 503);
assert.equal((await route.POST(new Request('http://127.0.0.1:3000/api/backend/agent', { method: 'POST', body: '{}' }))).status, 403);
assert.equal((await route.POST(new Request('http://127.0.0.1:3000/api/backend/agent', { method: 'POST', headers: { origin: 'https://bad.example' }, body: '{}' }))).status, 403);
assert.equal((await route.POST(post({ operation: 'delete' }))).status, 400);
assert.equal((await route.POST(post({ operation: 'run', message: 'hello', role: 'admin' }))).status, 400);
assert.equal((await route.POST(post({ operation: 'approve', task_id: '../../delete' }))).status, 400);
assert.equal((await route.POST(post({ operation: 'run', message: '가'.repeat(12000) }))).status, 413);
assert.equal((await route.POST(post({ operation: 'run', message: '합성 신청 검토', application_ids: ['SCH-001'], allow_drafts: false, history: [] }))).status, 200);
assert.equal(lastFetch.url, 'http://127.0.0.1:8000/agent/runs');
assert.equal(JSON.parse(lastFetch.body).message, '합성 신청 검토');
env.BUDDY_AGENT_ENABLED = 'false';
const before = fetches;
assert.equal((await route.GET(new Request('http://127.0.0.1:3000/api/backend/agent'))).status, 503);
assert.equal(fetches, before);
env.BUDDY_AGENT_ENABLED = 'true';
env.BUDDY_CLOUD_SHELL_ORIGIN = 'https://3000-demo.cs-region.cloudshell.dev';
assert.equal((await route.GET(new Request(env.BUDDY_CLOUD_SHELL_ORIGIN + '/api/backend/agent'))).status, 200);
assert.equal((await route.POST(new Request(env.BUDDY_CLOUD_SHELL_ORIGIN + '/api/backend/agent', { method: 'POST', headers: { origin: 'https://bad.example', 'content-type': 'application/json' }, body: '{}' }))).status, 403);
assert.equal((await route.POST(new Request('http://localhost:3000/api/backend/agent', { method: 'POST', headers: { origin: env.BUDDY_CLOUD_SHELL_ORIGIN, 'x-forwarded-host': '3000-demo.cs-region.cloudshell.dev', 'content-type': 'application/json' }, body: JSON.stringify({ operation: 'run', message: '검토', application_ids: ['SCH-001'], allow_drafts: false, history: [] }) }))).status, 200);
env.BUDDY_CLOUD_SHELL_ORIGIN = 'https://public.example';
assert.equal((await route.GET(new Request('https://public.example/api/backend/agent'))).status, 503);
console.log('6 TypeScript/TSX syntax checks and 17 proxy/security scenarios passed. Full Next typecheck/build is separate.');
