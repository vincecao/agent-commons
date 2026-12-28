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

## Harness-only guardrail (read before any content change)

The public repo is a **harness**: sync CLI, linker, profile entrypoints, shareable examples, and this skill. It must never contain actual instructions, rules, skills, notes, config values, or anything personal or work-related. Every byte of real content lives in the private payload (`rules/`, `skills/<layer>/`, `Agent Learning/`, `review-state/`, `profiles/omp/mcp.json`, `profiles/claude/RULES.md`) and syncs through `vincecao/agent-commons-sync`.

**Routing rule for any agent-commons request:**
- "Add/update a rule, skill, prompt, note, MCP config, or agent instruction" → write it under the private payload paths in the worktree (`rules/`, `skills/<layer>/`, `profiles/omp/mcp.json`, …), never under a public-tracked path. Then `pnpm backup sync`.
- "Add a new agent section, fix the linker, change sync behavior, add tooling" → public repo is correct.
- Unsure whether content is shareable → default private; promote to public only on explicit request.

**Audit (mechanical guardrail):** run `pnpm audit:harness` — it fails when content paths are public-tracked, when both repos track the same file, and warns on unclassified public files or unsaved payload. Run it after any change that adds files, and mention its result. `pnpm check` covers sync state; `pnpm audit:harness` covers the harness boundary. The 12h auto-sync job runs it too and notifies on failure.

**New skill/rule workflow:** when adding or updating a skill or rule, after writing the files run a background DRY run to verify the whole pipeline before declaring done: `pnpm sync --dry-run` (link plan, no writes), `pnpm check` (both repos synced), `pnpm audit:harness` (boundary clean). Spawn it as a background bash job (`async`/`timeout:0` or a named job) so the turn isn't blocked, then read its output and fix anything it flags.

Never `git add` a file under `rules/`, `skills/` (except `skills/harness/`), `Agent Learning/`, `.obsidian/`, `review-state/`, or the two machine-specific profile files to the public repo — they are gitignored; if `git add -f` or a `.gitignore` edit is needed, stop and re-route to the private payload instead.

**Cloud/container sessions:** the README's "Cloud agents" section is the contract. When asked to set up or work in a cloud session, first ask the user whether it is **work or personal** — the answer selects `AGENT_COMMONS_LAYERS` (work → `work*` layers, personal → `personal*` layers; never guess). Payload comes from a sibling `agent-commons-sync` clone via `scripts/attach-payload.sh`, not `.git-private`. Cloud sessions must re-run `pnpm backup sync && pnpm sync` during the session and before finishing, since nothing persists locally.

## Source layout

- This public repo is harness only; all content is private payload. Do not add content skills here.
- Private live rules: `rules/<rule>.md` or `rules/<layer>/<rule>.md` (gitignored except `.gitkeep`)
- Private live skills: `skills/<name>/SKILL.md` or `skills/<layer>/<name>/SKILL.md` (gitignored except `skills/harness/`)
- Layers are any folder names; sync flattens them, fails on duplicate names, and prunes stale managed links. `pnpm sync --layers a,b` installs a subset.
- Layer selection resolves: `--layers` flag → `$AGENT_COMMONS_LAYERS` → `machines.yml` → all layers. `machines.yml` (gitignored, private payload) maps hostnames to per-machine `layers` and `env` vars; `pnpm sync` prints the resolved env, agents read the file directly, scripts use `${VAR:-default}`.
- In a container where the payload is a sibling clone, `scripts/attach-payload.sh <payload-dir>` links it in and syncs.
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
