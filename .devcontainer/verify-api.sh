#!/usr/bin/env bash
set -euo pipefail
pnpm lint:api
pnpm test:api
pnpm build:api
uv run --project apps/api python - <<'PY'
import json
import socket
import subprocess
import sys
import time
import urllib.request

with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
process = subprocess.Popen(
    [sys.executable, "-m", "uvicorn", "app.main:app", "--app-dir", "apps/api",
     "--host", "127.0.0.1", "--port", str(port)],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
try:
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError("Uvicorn exited before health check")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=1) as response:
                assert response.status == 200
                assert json.load(response) == {"status": "ok"}
                print("Linux live /health: PASS")
                break
        except OSError:
            time.sleep(0.1)
    else:
        raise RuntimeError("Health check timed out")
finally:
    process.terminate()
    process.wait(timeout=10)
PY
