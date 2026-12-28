# agent-commons

Shared agent rules, skills, profiles, and sync tooling for local AI agent CLIs.

`agent-commons` is a git-backed source of truth for personal agent defaults. It keeps reusable instructions in this repo, then symlinks them into each tool's native config directory so Claude, OMP, Codex, OpenCode, Gemini, Cursor, and `.agents`-based tools read the same rules/skills without duplicated files.

## At a glance

- **What:** one folder (`~/agent-commons`) that holds your agent rules, skills and profiles, and symlinks them into every agent CLI's config dir.
- **Two repos, one folder:** the public repo (`.git`, `vincecao/agent-commons`) holds the tooling. The private repo (`.git-private`, `vincecao/agent-commons-sync`) holds everything the public `.gitignore` ignores: your personal rules, skills, notes and review results.
- **Why split:** the tooling is shareable; personal prompts, machine paths and review data are not. The public `.gitignore` is the only list: ignored = private.

### Daily commands

Three commands cover the day:

| Command | What it does |
|---|---|
| `pnpm sync` | Links rules, skills and profiles into every agent (`--dry-run` to preview). Warns, without failing, if private content is unsaved or either repo is out of step with its remote. |
| `pnpm backup sync` | Backs up private content: save (commit new and changed files), pull from the private remote (fast-forward or rebase), push. Stops with a message on a conflict; never forces. |
| `pnpm check` | Fetches both remotes, shows `status -sb` and pending pushes/pulls/changes for the public and private repo, then `all synced` or what's pending (exit 1). `--no-fetch` skips the network. |
| `pnpm audit:harness` | Enforces the harness boundary: fails if content paths are public-tracked or both repos track the same file; warns on unclassified public files and unsaved payload. |

Tooling changes (tracked files) still go through ordinary `git add/commit/push`.

## Harness only

This public repo is a harness: the sync CLI, agent path mapping, profile entrypoints, the backup script, and examples. It ships no opinions about how you work. All real content (rules, skills, how you group them) is private payload from the second repo. The harness never names or interprets your content; it only discovers and links it. The one tracked skill, `skills/harness/agent-commons/`, documents the harness itself.

## What this repo does

- Stores private local rule files in ignored `rules/`.
- Stores private local Agent Skills in ignored `skills/`.
- Stores tool-specific entrypoints in `profiles/<agent>/`.
- Runs `scripts/sync-agent-commons.ts` to install symlinks into local agent config paths.
- Flattens content layers (see [Content layers](#content-layers)) into each agent's single skill and rule directory, and prunes managed links whose source is gone or deselected.
- Backs up pre-existing user files before replacing them with managed symlinks.
- Uses `.agent-commons-id` to identify links from another `agent-commons` checkout and relink them safely.

## Quick start

```bash
gh repo clone vincecao/agent-commons ~/agent-commons
cd ~/agent-commons
pnpm install
pnpm sync --dry-run
pnpm sync
```

Target one agent:

```bash
pnpm sync --only omp
pnpm sync --only claude
pnpm sync --only opencode
pnpm sync --only hermes
```

Test against a fake home directory:

```bash
pnpm sync --home /tmp/agent-home --dry-run
pnpm sync --home /tmp/agent-home --only cursor
```

## Repository layout

```text
.
├── .agent-commons-id              # Ownership marker for safe relinking
├── rules/                         # Ignored: your private rule files, flat or in layer folders
│   └── .gitkeep
├── skills/                        # Ignored: your private Agent Skills, flat or in layer folders
│   ├── .gitkeep
│   └── harness/agent-commons/     # Tracked: the harness's own management skill
│       └── SKILL.md
├── scripts/                       # Tracked harness entrypoints
│   ├── sync-agent-commons.ts      # `pnpm sync`
│   ├── private-backup.sh          # `pnpm backup`, `pnpm check`, `pnpm audit:harness`
│   ├── auto-sync.sh               # 12h scheduled sync (LaunchAgent on macOS)
│   └── attach-payload.sh          # link a sibling payload clone, then sync
├── examples/                      # Tracked examples; safe for public repo
│   ├── profiles/
│   │   └── omp/mcp.json           # Template for the ignored personal mcp.json
│   ├── rules/
│   │   ├── defaults.md
│   │   └── rtk.md
│   └── skills/
│       └── example-skill/
│           └── SKILL.md
├── profiles/                      # Tracked agent-specific entrypoints
│   ├── agents/README.md
│   ├── claude/CLAUDE.md
│   ├── claude/RULES.md            # Ignored: employer-specific conventions
│   ├── codex/AGENTS.md
│   ├── cursor/rules/agent-commons.mdc
│   ├── gemini/GEMINI.md
│   ├── omp/RULES.md
│   ├── omp/TITLE_SYSTEM.md
│   ├── omp/extensions/            # OMP extensions linked into ~/.omp/agent
│   ├── omp/mcp.json               # Ignored: machine-specific MCP servers
│   └── opencode/AGENTS.md
├── src/
│   ├── fs-utils.ts
│   ├── layers.ts                  # Layer discovery and duplicate-name check
│   ├── linker.ts                  # Safe symlink/backup/prune behavior
│   ├── sections.ts                # Agent path mapping
│   └── sync.ts                    # Core sync orchestration
└── tests/
    ├── fs-utils.test.ts
    └── sync.test.ts
```

## Content layers

Agents read one flat directory of skills and one of rules. The source side may be grouped into layers so content stays modular:

```text
skills/<skill>/SKILL.md            # root level: always installed
skills/<layer>/<skill>/SKILL.md    # a layer: any folder that is not itself a skill
rules/<rule>.md
rules/<layer>/<rule>.md
```

- Layers are discovered, never declared. Name and number them however you like; the harness attaches no meaning to a layer name.
- Every layer installs by default. `pnpm sync --layers a,b` installs only those layers plus root-level items, and prunes managed links from the rest. Fewer installed skills means fewer skill descriptions loaded into every agent session.
- Installed names are flat, so a skill or rule name must be unique across layers; sync fails on a duplicate and names both paths.
- Only one level of layers is read. Deeper folders belong to the skill. Dot-folders and `node_modules` are never layers; a layer may be a symlink to a folder elsewhere.
- An unknown name in `--layers` is an error, so a typo cannot uninstall everything.
- Layer selection resolves in order: `--layers` flag → `$AGENT_COMMONS_LAYERS` → `machines.yml` → all layers. `machines.yml` (gitignored, private payload) maps hostnames to per-machine layers and env vars:

  ```yaml
  machines:
    my-laptop:
      layers: base,local,personal,personal-cloud,harness,cloud,cloud-claude
      env:
        LIGHTFIELD_REPO: $HOME/lightfield
    work-mac:
      layers: base,work,work-local,local,harness
      env:
        LIGHTFIELD_REPO: $HOME/repo/lightfield
  defaults:  # optional fallback when hostname has no entry
    layers: base,harness
  ```

  `pnpm sync` prints the resolved env vars; agents read `machines.yml` directly, and scripts use `${VAR:-default}`.
- Profile entrypoints that import a rule by name (for example `@rules/<file>.md`) need the layer holding that rule to stay selected.

### Payload cloned beside the harness (cloud containers, CI)

Where the private repo is a sibling clone rather than restored through `.git-private`, attach it:

```bash
AGENT_COMMONS_LAYERS=a,b bash scripts/attach-payload.sh ../<payload-clone>
```

It links the payload's layers, root-level items and profile files into this worktree (all on gitignored paths, never over tracked content), installs dependencies if needed, and runs the sync for the sections in `AGENT_COMMONS_SECTIONS` (default `claude agents`). The same selection mechanism then serves a laptop and a container; only the list differs.

## Cloud agents

Cloud/agent-container sessions (Claude Code cloud, Devin, Codex cloud, CI runners, devcontainers) get the same rules and skills as a laptop, through the same sync — the difference is only *which layers* are installed and *where the payload comes from*.

**Work vs personal.** Before setting up or running a cloud session, ask the user whether the session is **work** or **personal**. The answer picks the layer selection (`AGENT_COMMONS_LAYERS`):

| Context | Typical layers |
|---|---|
| Personal | `personal`, `personal-cloud`, `cloud`, `cloud-claude`, `base` |
| Work | `work`, `work-cloud`, `cloud`, `cloud-claude`, `base` |

When in doubt, ask — do not guess from the repo or task text. A work session must not pull personal layers and vice versa.

**Set up a cloud container:**

```bash
# 1. clone the public harness
gh repo clone vincecao/agent-commons ~/agent-commons && cd ~/agent-commons
# 2. provide the private payload — either restore through .git-private,
#    or clone agent-commons-sync as a sibling and attach it:
git clone https://github.com/vincecao/agent-commons-sync.git ../agent-commons-payload
AGENT_COMMONS_LAYERS=work,work-cloud,cloud,cloud-claude,base bash scripts/attach-payload.sh ../agent-commons-payload
# 3. install agent CLIs' config as usual
pnpm install && pnpm sync
```

`attach-payload.sh` links the payload's layers, root items and profile files into the worktree on gitignored paths, installs deps, and syncs only the sections in `AGENT_COMMONS_SECTIONS` (default `claude agents`). It never writes tracked content.

**Keep cloud sessions in sync.** A cloud session's memory of rules/skills is only as fresh as its last sync. The contract for every cloud agent:

- At session start (or when the user asks for commons/rules/skills), run `pnpm sync` so links reflect the current payload — and `pnpm check` if the session will commit or push agent-facing changes.
- When the session learns something durable (a corrected rule, a new workflow, a preference), write it into the private payload paths (`rules/`, `skills/<layer>/`, `Agent Learning/`) and run `pnpm backup sync` so other machines and future sessions get it. Never write personal/work content into public-tracked paths — `pnpm audit:harness` enforces this.
- Re-sync periodically (the laptop's 12h `auto-sync.sh` covers local machines; in a container, re-run `pnpm backup sync && pnpm sync` at least once per working session, and before finishing if anything changed).
- Cloud sessions do not share a filesystem with the laptop: anything not pushed to `agent-commons-sync` is lost when the container dies.

## Private content policy

`rules/` and `skills/` are intentionally gitignored so personal prompts, workflows, and local machine assumptions do not get pushed by accident. The one tracked exception is `skills/harness/`, which holds the management skill for the harness itself. How you name and fill your own layers is private. Individual profile files join the ignore list when they carry absolute machine paths or employer-specific conventions.

```gitignore
/rules/*
!/rules/.gitkeep
/skills/*
!/skills/.gitkeep
!/skills/harness/
!/skills/harness/**
/Agent Learning/
/.obsidian/
/review-state/
/profiles/omp/mcp.json
/profiles/claude/RULES.md
```

Everything on that list is backed up by the private repo described in [Private payload backup](#private-payload-backup).

Use `examples/` for public templates. Copy examples into the ignored live directories when you want to activate them:

```bash
cp examples/rules/defaults.md rules/defaults.md
cp -R examples/skills/example-skill skills/example-skill
pnpm sync
```

## Private payload backup

Two repos share one working tree at `~/agent-commons`:

| Repo | Git dir | Visibility | Owns |
|---|---|---|---|
| `vincecao/agent-commons` | `.git` | public | harness: `src/`, `scripts/`, `examples/`, `profiles/`, `skills/harness/` |
| `vincecao/agent-commons-sync` | `.git-private` | private | everything the public repo ignores: `rules/`, private `skills/*`, `Agent Learning/`, `.obsidian/`, machine-specific profile files |

The payload is exactly the set of files the public `.gitignore` excludes, minus build output and machine junk, so privatizing one more file means adding it to `.gitignore` and running `pnpm backup save` — no list to maintain in two places. `scripts/private-backup.sh` drives the private git dir over the same worktree and force-adds that set, because the worktree `.gitignore` outranks `.git-private/info/exclude` and an ignore inversion inside the private git dir would silently match nothing.

Profile entrypoints stay public so a fresh clone of the harness alone still links working defaults. Only files that cannot be shared move to the payload: `profiles/omp/mcp.json` (absolute binary paths for local MCP servers, with a shareable template in `examples/profiles/omp/mcp.json`) and `profiles/claude/RULES.md` (employer-specific ticket conventions).

```bash
pnpm backup init            # once per machine: create .git-private, wire the remote
pnpm backup save [message]  # stage + commit payload changes (new and modified)
pnpm backup push            # publish to the private remote
pnpm backup pull            # fast-forward from the private remote
pnpm backup sync [message]  # save + pull (ff or rebase) + push; stops on conflict
pnpm backup status          # tracked count, dirty tracked files, and new files `save` would add
pnpm backup restore [--force]  # fresh machine: clone + check out the payload
pnpm backup git log --stat  # any git command against the private repo
```

Not backed up even though ignored (see `PAYLOAD_EXCLUDES` in `private-backup.sh`): `node_modules/`, `dist/`, `coverage/`, `.vitest/`, `tmp/`, `.env*`, `*.log`, `*.backup.*`, `.DS_Store`, and the bulky review-state files below.

### Review results (`review-state/`)

Code-review runs (goldfish) write here, one folder per repo: `review-state/<owner>-<repo>/goldfish/`. The review skill and the local review dashboard both pass `--out` and `--ledger` to that folder, so they share one ledger and never rerun the same lane on the same head.

| Backed up | Not backed up |
|---|---|
| `lane-ledger.json`, `*/merged.json`, `*/review.json`, `*/threads.json` | `*.raw.txt` (raw lane transcripts), `*threads.txt`, `*resp.json`, `run.log` |

Per-PR state files (`.agent-review-state/<pr>.json`) stay in each code clone; only goldfish output lives here.

Override the remote with `AGENT_COMMONS_PRIVATE_REMOTE`.

### New machine

```bash
gh repo clone vincecao/agent-commons ~/agent-commons
cd ~/agent-commons
bash scripts/private-backup.sh restore
pnpm install
pnpm sync
```

`restore` clones the private repo into `.git-private` and checks the payload out into the worktree; it refuses to clobber existing local files unless you pass `--force`. `pnpm sync` then links the restored rules, skills, and profiles into every agent section (claude, omp, codex, cursor, …).

Without the private repo the harness still works on its own — `pnpm sync` links the public profiles, and personal content starts empty:

```bash
cp examples/profiles/omp/mcp.json profiles/omp/mcp.json
cp examples/rules/defaults.md rules/defaults.md
```

No path is tracked by both repos, so `git status` stays clean on both sides: the public repo ignores the payload, and the private repo tracks only payload paths (`status.showUntrackedFiles=no` keeps public-repo files out of its view). `pnpm backup save` untracks anything that later becomes public-tracked, so the two sets cannot drift into overlap.

## Troubleshooting

- **Is everything backed up?** `pnpm check`. Anything not synced is listed as `pending (public|private): …`.
- **What would a backup add?** `pnpm backup status` lists new files as `??` (excluded files never appear).
- **A file should be private but shows in public `git status`.** Add it to `.gitignore`, then `git rm --cached <file>` and `pnpm backup save`.
- **A private file should become public.** Remove it from `.gitignore`, `git add` it; the next `pnpm backup save` untracks it from the private repo.
- **`pnpm backup sync` stops with "private repo conflict".** Both machines changed the same private file. Nothing was pushed or lost; run `pnpm backup git pull --rebase origin main`, fix the files, `pnpm backup git rebase --continue`, then `pnpm backup sync`. Never force-push.
- **`pnpm sync` prints "agent-commons warning".** Informational; links were still made. Run `pnpm backup sync` and/or push the public repo. Set `AGENT_COMMONS_NO_CHECK=1` to silence it (e.g. with `--home` test dirs).
- **`pnpm audit:harness` fails.** Personal/work content leaked into a public-tracked path, or both repos track the same file. Move the flagged files into the private payload (`rules/`, `skills/<layer>/`, …) and run `pnpm backup save`; the overlap case fixes itself on the next `pnpm backup sync`. The 12h `auto-sync.sh` job runs this check and notifies on failure.
- **`restore` refuses to run.** Local files differ from the backup; save them (`pnpm backup save`) or rerun with `--force` to overwrite.
- **A sync replaced my file.** It was moved to `*.backup.<timestamp>` next to the link; copy it back into `rules/`, `skills/` or `profiles/` and re-run `pnpm sync`.

## Dynamic linking model

The sync command scans repo content. Adding a new private rule, skill, or profile file usually needs no script change.

```text
skills/[<layer>/]*/SKILL.md          -> every configured skill root
rules/[<layer>/]*.md, *.mdc          -> every configured rule root
profiles/<agent>/**      -> that agent's profile root, preserving nested paths
```

Examples:

```text
skills/release-helper/
└── SKILL.md
```

```markdown
<!-- rules/code-review.md -->
---
description: Shared review standards
alwaysApply: false
---

# Code Review

- Report only actionable findings.
- Include exact file and line when possible.
```

```markdown
<!-- profiles/omp/RULES.md -->
# OMP Always-On Rules

Use shared defaults and verify non-trivial changes.
```

Then re-run:

```bash
pnpm sync
```

## Supported agents and frameworks

| Section | Profile root | Skills root | Rules root | Notes |
|---|---|---|---|---|
| `claude` | `~/.claude/**` | `~/.claude/skills/*` | `~/.claude/rules/*` | Uses `CLAUDE.md` as profile entrypoint. |
| `omp` | `~/.omp/agent/**` | `~/.omp/agent/skills/*` | `~/.omp/agent/rules/*` | Top-level `RULES.md` is OMP's sticky always-apply entrypoint. |
| `agents` | `~/.agents/**` | `~/.agents/skills/*` | `~/.agents/rules/*` | Generic `.agents` convention used by multiple tools. |
| `codex` | `~/.codex/**` | `~/.codex/skills/*` | `~/.codex/rules/*` | Uses `AGENTS.md` as profile entrypoint. |
| `opencode` | `~/.config/opencode/**` | `~/.config/opencode/skills/*` | — | Uses `AGENTS.md` plus skill directories. |
| `gemini` | `~/.gemini/**` | — | — | Uses `GEMINI.md` as profile/context entrypoint. |
| `cursor` | `~/.cursor/**` | — | `~/.cursor/rules/*` | Uses `.mdc`/Markdown rules. |
| `hermes` | `~/.hermes/**` (opt-in) | `~/.hermes/skills/*` | — | Skills-only by default: skills link flat as `~/.hermes/skills/<name>/` (Hermes also supports category dirs). No native rules dir. No profile files ship, so Hermes's own `SOUL.md` is never touched; create `profiles/hermes/SOUL.md` to opt in to managing it. |

## Skill format

Shared skills use the Agent Skills convention: one directory per skill, with `SKILL.md` as the entrypoint.

```text
skills/my-skill/
└── SKILL.md
```

```yaml
---
name: my-skill
description: >
  Trigger-oriented description. Mention when the skill should be used.
---
```

```markdown
# My Skill

Operational instructions go here.
```

## Sync behavior and safety

```bash
pnpm sync --help
```

Rules:

- Missing destination: create symlink.
- Correct symlink: leave untouched.
- Existing regular file/dir: move to `*.backup.<timestamp>`, then install commons symlink.
- Existing user symlink: move to `*.backup.<timestamp>`, then install commons symlink.
- Existing agent-commons-owned symlink: relink to the current checkout without backup.
- Missing source or missing `.agent-commons-id`: hard fail.
- Dry run prints all operations without writing.

This means first sync migrates local manual files into backups. After that, agent config locations stay in sync with this repo through symlinks.

Hermes-specific caveat: Hermes's `~/.hermes/SOUL.md` is the agent's system prompt (Nous-authored by default). This repo ships no `profiles/hermes/` files, so syncing the `hermes` section only adds skill symlinks and never touches `SOUL.md` or any other Hermes config. To manage `SOUL.md` from this repo, create `profiles/hermes/SOUL.md` yourself — the next sync then backs up the existing file as `SOUL.md.backup.<timestamp>` before linking. Keep that file agent-facing only: it ships as prompt bytes in every Hermes conversation. Hermes has no native rules directory, so `rules/*.md` are not linked for this section.

## For agents editing this repo

- Treat `rules/` and `skills/` as private local state; they are ignored by git on purpose.
- This repo is a harness. Do not add content skills or rules to it, and do not teach the sync code what any layer name means.
- The only tracked skill is `skills/harness/agent-commons/`.
- Put public/shareable examples under `examples/`, not live `rules/` or private `skills/`.
- Keep tool-specific entrypoints under `profiles/<agent>/`.
- Do not hardcode new file names in sync logic unless adding a new agent section.
- Update `SECTION_NAMES` and `SECTION_CONFIGS` in `src/sections.ts` when adding a new supported framework.
- Preserve backup-first behavior for existing user files/links.
- Run verification before committing:

```bash
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build
```

## Adding another agent section

Agent paths are configured in `src/sections.ts`:

```typescript
const SECTION_CONFIGS = {
  omp: {
    profileRoot: [".omp", "agent"],
    skillsRoot: [".omp", "agent", "skills"],
    rulesRoot: [".omp", "agent", "rules"],
  },
} as const;
```

Add a framework by adding:

1. `profiles/<name>/` with native entrypoint files,
2. `<name>` to `SECTION_NAMES`,
3. `<name>` in `SECTION_CONFIGS`.

Use `null` for unsupported roots:

```typescript
const SECTION_CONFIGS = {
  gemini: {
    profileRoot: [".gemini"],
    skillsRoot: null,
    rulesRoot: null,
  },
} as const;
```

## Development

```bash
pnpm install
pnpm sync --dry-run
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm build
```

## License

MIT
