import { existsSync, readFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { parseLayerList } from "./layers";

export interface MachineConfig {
  readonly layers?: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

interface MachinesFile {
  readonly machines?: Record<string, MachineConfig>;
  readonly defaults?: MachineConfig;
}

/**
 * Load machine-specific config from `<root>/machines.yml` (gitignored, private payload).
 * The file maps hostnames to layer selections and env vars; `defaults` applies when
 * the hostname has no entry. Returns undefined when the file or entry is absent.
 */
export function loadMachineConfig(root: string): MachineConfig | undefined {
  const file = join(root, "machines.yml");
  if (!existsSync(file)) return undefined;

  let doc: MachinesFile;
  try {
    doc = parse(readFileSync(file, "utf8")) as MachinesFile;
  } catch (error) {
    throw new Error(`machines.yml: ${error instanceof Error ? error.message : String(error)}`);
  }

  const host = hostname();
  const entry = doc.machines?.[host];
  const fallback = doc.defaults;

  if (!entry && !fallback) return undefined;

  const layersRaw = entry?.layers ?? fallback?.layers;
  return {
    layers: typeof layersRaw === "string" ? parseLayerList(layersRaw) : layersRaw,
    env: { ...fallback?.env, ...entry?.env },
  };
}

/** Resolve the effective layer list: CLI flag > env var > machines.yml > all layers. */
export function resolveLayers(
  root: string,
  cliLayers: readonly string[] | undefined,
  envLayers: string | undefined,
): readonly string[] | undefined {
  if (cliLayers) return cliLayers;
  const fromEnv = parseLayerList(envLayers);
  if (fromEnv) return fromEnv;
  return loadMachineConfig(root)?.layers;
}
