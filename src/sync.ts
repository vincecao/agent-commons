import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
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
