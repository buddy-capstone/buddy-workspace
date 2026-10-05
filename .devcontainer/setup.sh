#!/usr/bin/env bash
set -euo pipefail
# Windows bind mounts may be owned by root. Trust only this workspace in the container.
buddy_workspace_dir="$(pwd -P)"
if ! git config --global --get-all --fixed-value safe.directory "$buddy_workspace_dir" >/dev/null; then
  git config --global --add safe.directory "$buddy_workspace_dir"
fi
sudo chown "$(id -u):$(id -g)" node_modules apps/web/node_modules apps/api/.venv apps/web/.next
corepack enable
corepack prepare pnpm@12.9.1 --activate
python -m pip install --user uv==0.12.17
export PATH="$HOME/.local/bin:$PATH"
pnpm install --frozen-lockfile
uv sync --project apps/api --locked
pnpm env:init
# Supabase starts separately: pnpm db:start (Docker required).
