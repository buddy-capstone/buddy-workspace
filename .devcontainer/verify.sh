#!/usr/bin/env bash
set -euo pipefail
node --version
python --version
pnpm --version
uv --version
gh --version | head -n 1
docker info --format '{{.ServerVersion}}'
pnpm lint:web
pnpm typecheck:web
pnpm build:web
bash .devcontainer/verify-api.sh
