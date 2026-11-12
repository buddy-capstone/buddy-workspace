// Configure local development only. Never prints or replaces an existing token.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiPath = path.join(root, 'apps/api/.env');
const webPath = path.join(root, 'apps/web/.env.local');
async function read(file) { try { return await readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } }
function value(source, key) { return source.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, ''); }
function update(source, settings) {
  for (const [key, val] of Object.entries(settings)) {
    const pattern = new RegExp(`^${key}=.*$`, 'm');
    source = pattern.test(source) ? source.replace(pattern, `${key}=${val}`) : source.trimEnd() + `\n${key}=${val}\n`;
  }
  return source;
}
const [api, web] = await Promise.all([read(apiPath), read(webPath)]);
const tokens = [value(api, 'BUDDY_AGENT_TOKEN'), value(web, 'BUDDY_AGENT_TOKEN')].filter(Boolean);
if (tokens.some(token => token.length < 32 || !/^[A-Za-z0-9_-]+$/.test(token)) || new Set(tokens).size > 1) {
  throw new Error('기존 에이전트 토큰 설정이 일치하지 않습니다. 두 서버 설정을 직접 확인해 주세요.');
}
const token = tokens[0] ?? randomBytes(32).toString('hex');
await writeFile(apiPath, update(api, { OLLAMA_AGENT_ENABLED: 'true', BUDDY_AGENT_TOKEN: token, OLLAMA_BASE_URL: value(api, 'OLLAMA_BASE_URL') ?? 'http://127.0.0.1:11434', OLLAMA_MODEL: value(api, 'OLLAMA_MODEL') ?? 'qwen3:8b' }), 'utf8');
await writeFile(webPath, update(web, { BUDDY_AGENT_ENABLED: 'true', BUDDY_AGENT_TOKEN: token, API_INTERNAL_BASE_URL: value(web, 'API_INTERNAL_BASE_URL') ?? 'http://127.0.0.1:8000' }), 'utf8');
console.log('로컬 에이전트 설정을 저장했습니다. 웹과 API를 다시 시작하세요. 인증 값은 출력하지 않았습니다.');
