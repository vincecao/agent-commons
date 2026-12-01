import { existsSync, statSync, type Dirent } from "node:fs";
import { join } from "node:path";
import { sortedEntries } from "./fs-utils";

// Items directly under the content root belong to this implicit layer and are always installed.
export const ROOT_LAYER = ".";

export interface LayerItem {
  /** Installed name; must be unique across layers because agents read one flat directory. */
  readonly name: string;
  readonly src: string;
  readonly layer: string;
}

type ItemTest = (dir: string, name: string, isDirectory: boolean) => boolean;

const isSkill: ItemTest = (dir, name, isDirectory) => isDirectory && existsSync(join(dir, name, "SKILL.md"));
const isRule: ItemTest = (_dir, name, isDirectory) => !isDirectory && (name.endsWith(".md") || name.endsWith(".mdc"));

/** A skill is a directory holding SKILL.md; any other directory under the root is a layer of skills. */
export function collectSkills(root: string, layers?: readonly string[]): LayerItem[] {
  return collect(root, isSkill, layers);
}

/** A rule is a .md/.mdc file; directories under the root are layers of rules. */
export function collectRules(root: string, layers?: readonly string[]): LayerItem[] {
  return collect(root, isRule, layers);
}

/** Comma- or space-separated layer names; undefined (meaning every layer) when the list is empty or unset. */
export function parseLayerList(value: string | undefined): string[] | undefined {
  const layers = (value ?? "").split(/[\s,]+/).filter(Boolean);
  return layers.length > 0 ? layers : undefined;
}

/** Layer names present under a content root. */
export function listLayers(root: string): string[] {
  return sortedEntries(root)
    .filter(entry => isLayerDir(root, entry) && !existsSync(join(root, entry.name, "SKILL.md")))
    .map(entry => entry.name);
}

// Layers are discovered, not declared: the harness stays ignorant of what a layer means.
function collect(root: string, isItem: ItemTest, layers?: readonly string[]): LayerItem[] {
  const items: LayerItem[] = [];
  const wanted = (layer: string) => !layers || layers.includes(layer);

  for (const entry of sortedEntries(root)) {
    const isDirectory = isDirectoryEntry(root, entry);
    const children = isLayerDir(root, entry) ? itemsIn(join(root, entry.name), entry.name, isItem) : [];

    if (isItem(root, entry.name, isDirectory)) {
      // A folder cannot be both: silently picking one would uninstall the other.
      if (children.length > 0) throw new Error(`${join(root, entry.name)} is an item but also contains items; move one`);
      items.push({ name: entry.name, src: join(root, entry.name), layer: ROOT_LAYER });
    } else if (wanted(entry.name)) {
      items.push(...children);
    }
  }

  assertUniqueNames(items);
  return items;
}

function itemsIn(dir: string, layer: string, isItem: ItemTest): LayerItem[] {
  return sortedEntries(dir)
    .filter(child => isItem(dir, child.name, isDirectoryEntry(dir, child)))
    .map(child => ({ name: child.name, src: join(dir, child.name), layer }));
}

// Symlinked folders count, so a layer may live in another checkout.
function isDirectoryEntry(dir: string, entry: Dirent): boolean {
  if (entry.isDirectory()) return true;
  return entry.isSymbolicLink() && existsSync(join(dir, entry.name)) && statSync(join(dir, entry.name)).isDirectory();
}

function isLayerDir(dir: string, entry: Dirent): boolean {
  return !entry.name.startsWith(".") && entry.name !== "node_modules" && isDirectoryEntry(dir, entry);
}

function assertUniqueNames(items: readonly LayerItem[]): void {
  const seen = new Map<string, LayerItem>();
  for (const item of items) {
    const first = seen.get(item.name);
    if (first) throw new Error(`Duplicate name "${item.name}" in layers: ${first.src} and ${item.src}`);
    seen.set(item.name, item);
  }
}
