import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { default: manifest } = await import('../package.json', { with: { type: 'json' } });
const pnpmVersion = manifest.packageManager.split('@')[1];
const rows = [];
function check(name, ok, detail) { rows.push({ name, ok: Boolean(ok), detail }); }
function run(command, args) {
  const windowsPnpm = process.platform === 'win32' && command === 'pnpm';
  return spawnSync(windowsPnpm ? 'cmd.exe' : command,
    windowsPnpm ? ['/d', '/s', '/c', 'pnpm.cmd', ...args] : args,
    { cwd: root, encoding: 'utf8', timeout: 15000, windowsHide: true });
}

check('Node', process.versions.node.split('.')[0] === '24', process.version);
const pnpm = run('pnpm', ['--version']);
check('pnpm', pnpm.status === 0 && pnpm.stdout.trim() === pnpmVersion, `required ${pnpmVersion}`);
const uv = run('uv', ['--version']);
check('uv', uv.status === 0 && /^uv 0\.12\.17(?:\s|$)/.test(uv.stdout.trim()), 'required 0.12.17');
const git = run('git', ['rev-parse', '--is-inside-work-tree']);
check('Git checkout', git.status === 0, 'repository required');
const tracked = run('git', ['ls-files', '--cached']);
const trackedEnv = tracked.status === 0 && tracked.stdout.split(/\r?\n/).some(path =>
  /(^|\/)\.env($|\.)/.test(path) && !path.endsWith('/.env.example') && path !== '.env.example');
check('Environment tracking', tracked.status === 0 && !trackedEnv, 'runtime env files must be untracked');
for (const path of ['apps/api/.env', 'apps/web/.env.local']) {
  const ignored = run('git', ['check-ignore', '-q', '--', path]);
  check(path, existsSync(resolve(root, path)) && ignored.status === 0, 'must exist and be Git ignored; contents are never printed');
}
check('Web dependencies', existsSync(resolve(root, 'apps/web/node_modules/next/package.json')), 'run setup if missing');
const pythonPath = resolve(root, 'apps/api/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const python = run(pythonPath, ['--version']);
check('API Python', python.status === 0 && /^Python 3\.14\./.test(python.stdout.trim()), 'venv Python 3.14 required');
const docker = run('docker', ['info', '--format', '{{.ServerVersion}}']);
check('Docker engine', docker.status === 0 && docker.stdout.trim().length > 0, 'needed for Supabase and Dev Container');
if (process.argv.includes('--live')) {
  for (const [name, url] of [
    ['Web HTTP', 'http://localhost:3000'],
    ['API health', 'http://localhost:8000/health'],
    ['Supabase Studio', 'http://localhost:54323'],
  ]) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      const valid = response.ok && (name !== 'API health' || (await response.json()).status === 'ok');
      check(name, valid, `HTTP ${response.status}`);
    } catch {
      check(name, false, 'not reachable; start the corresponding local service');
    }
  }
}
for (const row of rows) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.name}: ${row.detail}`);
console.log('Read-only checks: no env values, Docker credentials, or database reset.');
if (rows.some(row => !row.ok)) process.exitCode = 1;
