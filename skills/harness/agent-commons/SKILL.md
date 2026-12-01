---
name: agent-commons
description: >
  Manage this agent-commons repo. Use when syncing shared agent rules, skills, and profiles;
  adding a new supported agent section; or debugging symlink/backup behavior.
---

# Agent Commons

This skill owns the sync CLI and repo conventions for `agent-commons`.

## Sync

```bash
pnpm sync --dry-run
pnpm sync
```

Target one section:

```bash
pnpm sync --only claude
pnpm sync --only omp
pnpm sync --only cursor
```

## Private payload backup

The payload is whatever the public repo ignores — `rules/`, private `skills/*`, `Agent Learning/`, `.obsidian/`, `review-state/` (goldfish ledgers and merged results; raw transcripts and logs are excluded), plus machine-specific profile files (`profiles/omp/mcp.json`, `profiles/claude/RULES.md`) — versioned by a second git dir, `.git-private`, pushed to the private repo `vincecao/agent-commons-sync`. The public repo never sees it.

```bash
pnpm backup sync    # save + pull (ff or rebase) + push; stops on conflict, never forces
pnpm check          # both repos: status, ahead/behind, "all synced" or pending (exit 1)
pnpm backup status  # preview: dirty tracked files + new files save would add
```

Daily flow is `pnpm sync`, `pnpm backup sync`, `pnpm check`. `pnpm sync` warns (non-blocking) when private content is unsaved or a repo is out of step; `AGENT_COMMONS_NO_CHECK=1` silences it. Don't call it synced until `pnpm check` prints `all synced`.

Fresh machine, after cloning the public repo:

```bash
bash scripts/private-backup.sh restore
pnpm install && pnpm sync
```

Payload selection derives from `git ls-files --others --ignored` on the public repo, then force-adds that list: worktree `.gitignore` outranks `.git-private/info/exclude`, so never switch it to ignore-inversion. Privatize a file by adding it to `.gitignore` and running `pnpm backup save`; keep profile entrypoints public unless they carry absolute machine paths or employer-specific conventions, so the harness stays usable on its own.

## Source layout

- This public repo is harness only; all content is private payload. Do not add content skills here.
- Private live rules: `rules/<rule>.md` or `rules/<layer>/<rule>.md` (gitignored except `.gitkeep`)
- Private live skills: `skills/<name>/SKILL.md` or `skills/<layer>/<name>/SKILL.md` (gitignored except `skills/harness/`)
- Layers are any folder names; sync flattens them, fails on duplicate names, and prunes stale managed links. `pnpm sync --layers a,b` installs a subset.
- `AGENT_COMMONS_LAYERS` holds a machine's standing selection (`--layers` overrides it). In a container where the payload is a sibling clone, `scripts/attach-payload.sh <payload-dir>` links it in and syncs.
- Public examples: `examples/`
- Agent entrypoints: `profiles/<agent>/`
- Entrypoints: `scripts/sync-agent-commons.ts`, `scripts/private-backup.sh`; logic in `src/`

## Safety invariant

Existing manual files or user symlinks at destination paths are moved to `*.backup.<timestamp>` before installing the managed symlink. Existing agent-commons-owned links may be relinked without backup.

## Verify

```bash
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build
```
