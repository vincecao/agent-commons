#!/usr/bin/env bash
# Use a private payload that is cloned beside this checkout (a cloud container, CI) instead of
# restored into it through .git-private: link the payload's content into this worktree, then sync.
# The links land on gitignored paths, so this checkout stays clean.
#
#   scripts/attach-payload.sh <payload-dir> [sync options...]
#
# Sections come from AGENT_COMMONS_SECTIONS (default "claude agents"); layers from --layers or
# AGENT_COMMONS_LAYERS, exactly as in `pnpm sync`.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PAYLOAD=${1:?usage: attach-payload.sh <payload-dir> [sync options...]}
shift
PAYLOAD=$(cd "$PAYLOAD" && pwd)

# Layers and root-level items: one link each, so sync sees them as its own content.
link_entries() {
  local dir=$1 entry name
  [ -d "$PAYLOAD/$dir" ] || return 0
  mkdir -p "$ROOT/$dir"
  for entry in "$PAYLOAD/$dir"/*; do
    name=$(basename "$entry")
    case $dir in
      skills) [ -d "$entry" ] || continue ;;
      rules) [ -d "$entry" ] || case $name in *.md | *.mdc) ;; *) continue ;; esac ;;
    esac
    # Never replace real content of this checkout (for example skills/harness).
    if [ -e "$ROOT/$dir/$name" ] && [ ! -L "$ROOT/$dir/$name" ]; then continue; fi
    ln -sfn "$entry" "$ROOT/$dir/$name"
  done
}

# Profiles: file by file, because the profile folders themselves are tracked here.
link_profiles() {
  local file rel
  [ -d "$PAYLOAD/profiles" ] || return 0
  while IFS= read -r file; do
    rel=${file#"$PAYLOAD/"}
    mkdir -p "$ROOT/$(dirname "$rel")"
    if [ -e "$ROOT/$rel" ] && [ ! -L "$ROOT/$rel" ]; then continue; fi
    ln -sfn "$file" "$ROOT/$rel"
  done < <(find "$PAYLOAD/profiles" -type f)
}

link_entries skills
link_entries rules
link_profiles

cd "$ROOT"
[ -d node_modules ] || pnpm install --frozen-lockfile --silent
for section in ${AGENT_COMMONS_SECTIONS:-claude agents}; do
  AGENT_COMMONS_NO_CHECK=1 pnpm --silent sync --only "$section" "$@"
done
