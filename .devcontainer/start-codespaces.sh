#!/usr/bin/env bash
set -euo pipefail

# Local containers keep the existing manual start workflow.
if [[ "${CODESPACES:-false}" != "true" ]]; then exit 0; fi
export PATH="$HOME/.local/bin:$PATH"
cd "$(dirname "$0")/.."
mkdir -p /tmp/buddy-development

if ! curl --silent --fail --connect-timeout 2 --max-time 5 http://127.0.0.1:8000/health >/dev/null; then
  nohup uv run --project apps/api uvicorn app.main:app --app-dir apps/api \
    --reload --reload-dir apps/api/app --host 127.0.0.1 --port 8000 \
    >/tmp/buddy-development/api.log 2>&1 </dev/null &
fi
if ! curl --silent --fail --connect-timeout 2 --max-time 5 http://127.0.0.1:3000 >/dev/null; then
  nohup pnpm --dir apps/web dev --hostname 0.0.0.0 --port 3000 \
    >/tmp/buddy-development/web.log 2>&1 </dev/null &
fi
echo "BUDDY Codespaces servers started. Open port 3000; API and database ports stay private."
