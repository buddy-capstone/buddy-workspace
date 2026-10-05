#!/usr/bin/env bash
set -euo pipefail

# Local containers keep the existing manual start workflow.
if [[ "${CODESPACES:-false}" != "true" ]]; then exit 0; fi
export PATH="$HOME/.local/bin:$PATH"
cd "$(dirname "$0")/.."
mkdir -p /tmp/buddy-development

if ! curl --silent --fail --noproxy '*' --connect-timeout 2 --max-time 5 http://127.0.0.1:8000/health >/dev/null; then
  nohup setsid --fork uv run --project apps/api uvicorn app.main:app --app-dir apps/api \
    --reload --reload-dir apps/api/app --host 127.0.0.1 --port 8000 \
    >/tmp/buddy-development/api.log 2>&1 </dev/null &
fi
if ! curl --silent --fail --noproxy '*' --connect-timeout 2 --max-time 5 http://127.0.0.1:3000 >/dev/null; then
  nohup setsid --fork pnpm --dir apps/web dev --hostname 0.0.0.0 --port 3000 \
    >/tmp/buddy-development/web.log 2>&1 </dev/null &
fi
# Detach from the lifecycle command and confirm both servers before reporting ready.
for attempt in {1..30}; do
  if curl --silent --fail --noproxy '*' --connect-timeout 2 --max-time 3 http://127.0.0.1:8000/health >/dev/null \
    && curl --silent --fail --noproxy '*' --connect-timeout 2 --max-time 4 http://127.0.0.1:3000/api/backend/health >/dev/null; then
    echo "BUDDY web and API are ready. Open port 3000; verify its sharing visibility in Ports."
    exit 0
  fi
  sleep 2
done
echo "BUDDY startup did not finish. Check /tmp/buddy-development/web.log and api.log." >&2
exit 1
