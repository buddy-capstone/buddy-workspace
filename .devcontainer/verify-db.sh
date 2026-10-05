#!/usr/bin/env bash
set -euo pipefail
# Uses this container's Docker daemon, independent of the Windows local stack.
trap 'pnpm db:stop' EXIT
pnpm db:start > /tmp/buddy-supabase-verification.log 2>&1
pnpm db:reset
pnpm db:test --replay-seed
echo "Dev Container local Supabase: PASS"
