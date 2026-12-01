import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command, InvalidArgumentError } from "commander";
import { parseLayerList } from "../src/layers";
import { SECTION_NAMES, isSectionSelection, type SectionSelection } from "../src/sections";
import { syncAgentCommons } from "../src/sync";

interface CliOptions {
  dryRun?: boolean;
  home: string;
  only: SectionSelection;
  layers?: string[];
  root?: string;
}

const program = new Command();

program
  .name("sync-agent-commons")
  .description("Symlink shared agent commons into local agent config directories.")
  .option("--dry-run", "print actions without changing files")
  .option("--home <path>", "target home directory", process.env.HOME ?? "")
  .option("--root <path>", "agent-commons repo root; defaults to this checkout")
  .option("--only <section>", `link one section: ${[...SECTION_NAMES, "all"].join(", ")}`, parseSection, "all")
  .option(
    "--layers <names>",
    "content layers under skills/ and rules/, comma-separated or repeated; default $AGENT_COMMONS_LAYERS, else all",
    parseLayers,
  )
  .action((options: CliOptions) => {
    const root = resolve(options.root ?? findRepoRoot(dirname(fileURLToPath(import.meta.url))));
    const home = resolve(options.home);

    syncAgentCommons({
      root,
      home,
      only: options.only,
      // The flag wins; the variable lets each machine or container keep its own standing selection.
      layers: options.layers ?? parseLayerList(process.env.AGENT_COMMONS_LAYERS),
      dryRun: options.dryRun ?? false,
    });

    warnUnsyncedPayload(root);
  });

program.parse();

function parseSection(value: string): SectionSelection {
  if (isSectionSelection(value)) return value;
  throw new InvalidArgumentError(`unknown section: ${value}`);
}

function parseLayers(value: string, previous: string[] = []): string[] {
  const layers = parseLayerList(value);
  if (!layers) throw new InvalidArgumentError("expected at least one layer name");
  return [...previous, ...layers];
}

function findRepoRoot(startDir: string): string {
  let current = resolve(startDir);

  while (true) {
    if (existsSync(resolve(current, "package.json")) && existsSync(resolve(current, "rules"))) return current;

    const parent = dirname(current);
    if (parent === current) throw new Error(`Could not find agent-commons root from ${startDir}`);
    current = parent;
  }
}

// Non-blocking: warn about unsaved private payload or private/public repos out of step with their
// remotes (last fetched state; no network). Never changes the exit code.
function warnUnsyncedPayload(root: string): void {
  if (process.env.AGENT_COMMONS_NO_CHECK) return;
  const script = resolve(root, "scripts/private-backup.sh");
  if (!existsSync(script) || !existsSync(resolve(root, ".git-private"))) return;
  spawnSync("bash", [script, "check", "--warn", "--no-fetch"], { stdio: "inherit" });
}
