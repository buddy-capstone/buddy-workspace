import { constants } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function initializeEnv(root) {
  const results = [];
  for (const [source, target] of [
    ['apps/api/.env.example', 'apps/api/.env'],
    ['apps/web/.env.example', 'apps/web/.env.local'],
  ]) {
    try {
      await copyFile(resolve(root, source), resolve(root, target), constants.COPYFILE_EXCL);
      results.push({ path: target, status: 'created' });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      results.push({ path: target, status: 'preserved' });
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    for (const result of await initializeEnv(root)) console.log(`${result.status}: ${result.path}`);
  } catch (error) {
    console.error(`Environment initialization failed (${error.code ?? 'unknown'}).`);
    process.exitCode = 1;
  }
}
