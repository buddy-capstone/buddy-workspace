import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeEnv } from './env-init.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = await import('../package.json', { with: { type: 'json' } });
const pnpmVersion = manifest.default.packageManager.split('@')[1];
function run(command, args, capture = false) {
  const windowsPnpm = process.platform === 'win32' && command === 'pnpm';
  return spawnSync(windowsPnpm ? 'cmd.exe' : command,
    windowsPnpm ? ['/d', '/s', '/c', 'pnpm.cmd', ...args] : args,
    { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' });
}

if (process.versions.node.split('.')[0] !== '24') {
  console.error('Node 24 is required. Use the configured Dev Container or install the documented version.');
  process.exit(1);
}
const pnpm = run('pnpm', ['--version'], true);
if (pnpm.status !== 0 || pnpm.stdout.trim() !== pnpmVersion) {
  console.error(`pnpm ${pnpmVersion} is required. See README.md or use the Dev Container.`);
  process.exit(1);
}
const uv = run('uv', ['--version'], true);
if (uv.status !== 0 || !/^uv 0\.12\.17(?:\s|$)/.test(uv.stdout.trim())) {
  console.error('uv 0.12.17 is required. See README.md or use the Dev Container.');
  process.exit(1);
}
for (const [command, args] of [
  ['pnpm', ['install', '--frozen-lockfile']],
  ['uv', ['sync', '--project', 'apps/api', '--locked']],
]) {
  const result = run(command, args);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
try {
  for (const result of await initializeEnv(root)) console.log(`${result.status}: ${result.path}`);
} catch (error) {
  console.error(`Environment initialization failed (${error.code ?? 'unknown'}).`);
  process.exit(1);
}
console.log('Dependencies and local environment files are ready. Database start/reset is separate.');
