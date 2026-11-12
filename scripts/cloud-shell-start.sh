#!/usr/bin/env bash
# Account-protected, temporary Cloud Shell preview. No billable resources created.
set -euo pipefail
cd "$(dirname "$0")/.."
workspace="$PWD"
runtime="${BUDDY_RUNTIME_DIR:-/tmp/buddy-runtime}"
mkdir -p "$runtime/tools" "$runtime/logs" "$runtime/models"
export UV_CACHE_DIR="$runtime/uv-cache"
export UV_PYTHON_INSTALL_DIR="$runtime/python"
export OLLAMA_NO_CLOUD=1
export OLLAMA_HOST=127.0.0.1:11434
export OLLAMA_MODELS="$runtime/models"
export OLLAMA_NUM_PARALLEL=1
export OLLAMA_MAX_LOADED_MODELS=1
export BUDDY_CLOUD_SHELL_ORIGIN="https://3000-${WEB_HOST:?Cloud Shell WEB_HOST is required}"
export OLLAMA_MODEL="${BUDDY_DEMO_MODEL:-qwen3:1.7b}"

if ! command -v uv >/dev/null; then
  python3 -m venv "$runtime/tools/uv"
  "$runtime/tools/uv/bin/pip" install uv==0.12.17
  export PATH="$runtime/tools/uv/bin:$PATH"
fi
if ! command -v pnpm >/dev/null; then
  npm install --prefix "$runtime/tools/node" pnpm@12.9.1
  export PATH="$runtime/tools/node/node_modules/.bin:$PATH"
fi
if ! command -v ollama >/dev/null; then
  if ! command -v zstd >/dev/null; then
    sudo apt-get update
    sudo apt-get install -y zstd
  fi
  mkdir -p "$runtime/tools/ollama"
  curl --fail --location --retry 2 https://ollama.com/download/ollama-linux-amd64.tar.zst -o "$runtime/tools/ollama.tar.zst"
  tar --zstd -xf "$runtime/tools/ollama.tar.zst" -C "$runtime/tools/ollama"
  export PATH="$runtime/tools/ollama/bin:$PATH"
fi

# Restore the font missing from the connector-downloaded snapshot. Retain the
# project's existing Pretendard license. Check the downloaded WOFF2 signature.
font="$workspace/apps/web/src/app/fonts/PretendardVariable.woff2"
if [[ ! -f "$font" ]]; then
  curl --fail --location --retry 2 https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/woff2/PretendardVariable.woff2 -o "$font"
  python3 - "$font" <<'PY'
import hashlib, pathlib, sys
p = pathlib.Path(sys.argv[1]); data = p.read_bytes()
if data[:4] != b'wOF2':
    raise SystemExit('Invalid font response')
print('Pretendard 1.3.9 font restored, bytes:', len(data))
PY
fi

pnpm install --frozen-lockfile
uv sync --project apps/api --frozen
node scripts/setup-agent.mjs

nohup ollama serve >"$runtime/logs/ollama.log" 2>&1 &
echo "$!" >"$runtime/ollama.pid"
for i in $(seq 1 60); do
  if curl --fail --silent http://127.0.0.1:11434/api/tags >/dev/null; then break; fi
  sleep 1
done
ollama pull "$OLLAMA_MODEL"
nohup uv run --project apps/api uvicorn app.main:app --app-dir apps/api --host 127.0.0.1 --port 8000 >"$runtime/logs/api.log" 2>&1 &
echo "$!" >"$runtime/api.pid"
nohup pnpm --dir apps/web dev --hostname 0.0.0.0 >"$runtime/logs/web.log" 2>&1 &
echo "$!" >"$runtime/web.pid"
printf '\nBUDDY preview: %s/agent\nLogs: %s/logs\n' "$BUDDY_CLOUD_SHELL_ORIGIN" "$runtime"
