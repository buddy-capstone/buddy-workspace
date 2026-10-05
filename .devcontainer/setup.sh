#!/usr/bin/env bash
set -euo pipefail
sudo chown "$(id -u):$(id -g)" node_modules apps/web/node_modules apps/api/.venv apps/web/.next
corepack enable
corepack prepare pnpm@12.9.1 --activate
python -m pip install --user uv==0.12.17
export PATH="$HOME/.local/bin:$PATH"
pnpm install --frozen-lockfile
uv sync --project apps/api --locked
# Supabase starts separately: pnpm db:start (Docker required).
