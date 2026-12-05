#!/usr/bin/env bash
# agent-commons auto-sync: run on a schedule (every 12h via LaunchAgent).
#
#   pnpm backup sync   save private payload, pull (ff/rebase), push; stops on conflict
#   pnpm sync          relink rules/skills/profiles into agent dirs (idempotent)
#   pnpm check         verify both repos report "all synced"
#   pnpm audit:harness enforce harness-only boundary (content must be private)
#
# Logs to ~/.agent-commons-sync.log; notifies via osascript when the sync fails
# or a conflict needs a human. Never force-pushes or resolves conflicts itself.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PATH="$HOME/.local/share/mise/installs/pnpm/10.28.0:$HOME/.local/share/mise/installs/node/22/bin:$HOME/Library/pnpm:$HOME/.local/share/mise/shims:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"

LOG="$HOME/.agent-commons-sync.log"
STAMP="$(date '+%Y-%m-%d %H:%M:%S')"

notify() {
  osascript -e "display notification \"$1\" with title \"agent-commons sync\" sound name \"Basso\"" 2>/dev/null || true
}

{
  echo "===== $STAMP ====="
  echo "--- pnpm backup sync ---"
  if ! pnpm backup sync; then
    echo "backup sync failed (likely a payload conflict)"
    notify "sync failed: conflict or error, run \`pnpm check\` in agent-commons"
    exit 1
  fi
  echo "--- pnpm sync ---"
  pnpm sync || echo "pnpm sync reported problems (see above)"
  echo "--- pnpm check ---"
  if ! pnpm check; then
    echo "check: not fully synced"
    notify "repos not synced after auto-sync, run \`pnpm check\` in agent-commons"
    exit 1
  fi
  echo "--- pnpm audit:harness ---"
  pnpm audit:harness || { echo "audit: harness boundary violation"; notify "agent-commons audit failed: personal content may be public-tracked"; exit 1; }
  echo "all synced"
} >>"$LOG" 2>&1
