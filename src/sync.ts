import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { sortedEntries, timestampForBackup } from "./fs-utils";
import { collectRules, collectSkills, listLayers, type LayerItem } from "./layers";
import { linkPath, pruneLinks, type LinkContext, type LinkTotals } from "./linker";
import { defaultSections, isSectionSelection, type AgentSection, type SectionName, type SectionSelection } from "./sections";

export interface SyncOptions {
  readonly root: string;
  readonly home: string;
  readonly only?: SectionSelection;
  /** Content layers (directories under skills/ and rules/) to install; default is every layer. */
  readonly layers?: readonly string[];
  readonly dryRun?: boolean;
  readonly logger?: (line: string) => void;
  readonly timestamp?: string;
}

export interface SyncSummary extends LinkTotals {
  readonly root: string;
  readonly sections: readonly SectionName[];
}

export function syncAgentCommons(options: SyncOptions): SyncSummary {
  const root = resolve(options.root);
  const only = options.only ?? "all";
  if (!isSectionSelection(only)) throw new Error(`Unknown section: ${only}`);

  assertKnownLayers(root, options.layers);

  const log = options.logger ?? console.log;
  const context: LinkContext = {
    root,
    dryRun: options.dryRun ?? false,
    timestamp: options.timestamp ?? timestampForBackup(),
    log,
    totals: { linked: 0, relinked: 0, backedUp: 0, ok: 0, pruned: 0 },
  };
  const sections = defaultSections(resolve(options.home)).filter(section => only === "all" || section.name === only);

  for (const section of sections) {
    log("");
    log(`== ${section.name} ==`);
    linkSection(root, section, context, options.layers);
  }

  warnMcpProfileDivergence(root, sections, log);

  log("");
  log(`Done. Agent commons linked from ${root}.`);

  return { root, sections: sections.map(section => section.name), ...context.totals };
}

// A mistyped layer would otherwise select nothing and prune every installed skill and rule.
function assertKnownLayers(root: string, layers?: readonly string[]): void {
  if (!layers) return;
  const known = new Set(["skills", "rules"].map(dir => join(root, dir)).filter(existsSync).flatMap(listLayers));
  const unknown = layers.filter(layer => !known.has(layer));
  if (unknown.length > 0) {
    throw new Error(`Unknown layer: ${unknown.join(", ")}. Available: ${[...known].sort().join(", ") || "(none)"}`);
  }
}

function linkSection(root: string, section: AgentSection, context: LinkContext, layers?: readonly string[]): void {
  const profiles = join(root, "profiles", section.name);
  if (existsSync(profiles)) linkProfiles(profiles, section.profileRoot, context);
  warnMcpServerPaths(join(profiles, "mcp.json"), context);

  // Skills and rules share one shape: layered sources flattened into one destination directory.
  const contents = [
    { src: join(root, "skills"), dest: section.skillsRoot, collect: collectSkills },
    { src: join(root, "rules"), dest: section.rulesRoot, collect: collectRules },
  ] as const;

  for (const content of contents) {
    if (content.dest && existsSync(content.src)) {
      linkItems(content.collect(content.src, layers), content.src, content.dest, context);
    }
  }
}

function linkItems(items: readonly LayerItem[], srcRoot: string, destRoot: string, context: LinkContext): void {
  for (const item of items) linkPath(item.src, join(destRoot, item.name), context);
  // Drop links to items that were removed, renamed, or belong to a layer no longer selected.
  pruneLinks(srcRoot, destRoot, new Set(items.map(item => item.name)), context);
}

// Profiles preserve nested paths so agent-specific native layouts stay intact.
function linkProfiles(srcRoot: string, destRoot: string, context: LinkContext): void {
  for (const entry of sortedEntries(srcRoot)) {
    const src = join(srcRoot, entry.name);
    const dest = join(destRoot, entry.name);

    if (entry.isDirectory()) {
      linkProfiles(src, dest, context);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      linkPath(src, dest, context);
    }
  }
}

// MCP servers are declared per section (profiles/<section>/mcp.json, gitignored payload), but the
// *names* are a shared contract: a rule may promise `mcp__linear__*` while only one harness has a
// `linear` server, which sends other harnesses searching forever for a tool that will never load.
// Warn (never fail) when a server present in one selected section's mcp.json is missing from
// another selected section that also ships an mcp.json, so the gap shows at sync time, not mid-task.
function warnMcpProfileDivergence(root: string, sections: readonly AgentSection[], log: (line: string) => void): void {
  const bySection = new Map<string, Set<string>>();
  for (const section of sections) {
    const names = mcpServerNames(join(root, "profiles", section.name, "mcp.json"));
    if (names) bySection.set(section.name, names);
  }
  if (bySection.size < 2) return;

  const union = new Set([...bySection.values()].flatMap(names => [...names]));
  for (const [section, names] of bySection) {
    const missing = [...union].filter(name => !names.has(name)).sort();
    if (missing.length > 0) log(`warn   mcp.json divergence: "${section}" is missing server(s) present elsewhere: ${missing.join(", ")}`);
  }
}

function mcpServerNames(mcpJson: string): Set<string> | null {
  if (!existsSync(mcpJson)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(mcpJson, "utf8"));
    if (typeof parsed !== "object" || parsed === null || !("mcpServers" in parsed)) return null;
    const servers = parsed.mcpServers;
    if (typeof servers !== "object" || servers === null || Array.isArray(servers)) return null;
    return new Set(Object.keys(servers));
  } catch {
    return null; // malformed mcp.json is the agent's problem, not the sync's
  }
}

// mcp.json is machine-specific payload (gitignored) and may carry absolute binary paths that go
// stale when the file syncs to another machine or the user account changes. OMP spawns stdio
// commands literally (no $HOME/~ expansion), so a missing path fails the whole server at connect.
// Warn instead of failing: a remote box may legitimately not have a given binary.
function warnMcpServerPaths(mcpJson: string, context: LinkContext): void {
  if (!existsSync(mcpJson)) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(mcpJson, "utf8"));
  } catch {
    return; // malformed mcp.json is the agent's problem, not the sync's
  }

  if (typeof parsed !== "object" || parsed === null || !("mcpServers" in parsed)) return;
  const servers = parsed.mcpServers;
  if (typeof servers !== "object" || servers === null || Array.isArray(servers)) return;

  for (const [name, server] of Object.entries(servers)) {
    const command =
      typeof server === "object" && server !== null && !Array.isArray(server) && "command" in server
        ? server.command
        : undefined;
    // Bare names are not resolved through PATH either (spawnRaw, not spawn), so only absolute
    // paths are checkable here.
    if (typeof command !== "string" || !isAbsolute(command) || existsSync(command)) continue;
    context.log(`warn   mcp.json server "${name}": command not found: ${command}`);
  }
}
