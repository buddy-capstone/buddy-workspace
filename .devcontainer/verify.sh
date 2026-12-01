#!/usr/bin/env bash
set -euo pipefail
node --version
python --version
pnpm --version
uv --version
gh --version | head -n 1
pnpm lint:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
bash .devcontainer/verify-api.sh
