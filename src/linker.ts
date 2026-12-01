import { existsSync, mkdirSync, readFileSync, readlinkSync, renameSync, statSync, symlinkSync, unlinkSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { safeLstat, shellQuote, sortedEntries } from "./fs-utils";

const OWNER_FILE = ".agent-commons-id";
const OWNER_KEY = "agent-commons/v1";

export interface LinkTotals {
  linked: number;
  relinked: number;
  backedUp: number;
  ok: number;
  pruned: number;
}

export interface LinkContext {
  readonly root: string;
  readonly dryRun: boolean;
  readonly timestamp: string;
  readonly log: (line: string) => void;
  readonly totals: LinkTotals;
}

export function linkPath(src: string, dest: string, context: LinkContext): void {
  if (!existsSync(src)) throw new Error(`Missing source: ${src}`);
  if (!isOwnedRoot(context.root)) throw new Error(`Missing ${OWNER_FILE} marker in ${context.root}`);

  run(context, ["mkdir", "-p", dirname(dest)], () => mkdirSync(dirname(dest), { recursive: true }));

  const destStat = safeLstat(dest);
  if (!destStat) {
    link(src, dest, context);
    return;
  }

  if (!destStat.isSymbolicLink()) {
    backupThenLink(src, dest, context, "user file exists");
    return;
  }

  // Only agent-commons-owned links get direct relink; user links first move aside.
  const current = readlinkSync(dest);
  if (current === src) {
    context.totals.ok += 1;
    context.log(`ok     ${dest} -> ${src}`);
    return;
  }

  if (!isOwnedLink(current, dest)) {
    backupThenLink(src, dest, context, `user link exists: ${current}`);
    return;
  }

  context.totals.relinked += 1;
  context.log(`relink ${dest} -> ${src} (was ${current})`);
  run(context, ["unlink", dest], () => unlinkSync(dest));
  link(src, dest, context);
}

/**
 * Remove links this tool made (same name as their target, pointing into srcRoot) that are not in `keep`.
 * User files and hand-made aliases are never touched.
 */
export function pruneLinks(srcRoot: string, destRoot: string, keep: ReadonlySet<string>, context: LinkContext): void {
  if (!existsSync(destRoot) || !statSync(destRoot).isDirectory()) return;
  const prefix = resolve(srcRoot) + sep;

  for (const entry of sortedEntries(destRoot)) {
    if (!entry.isSymbolicLink() || keep.has(entry.name)) continue;
    const dest = join(destRoot, entry.name);
    const target = readlinkSync(dest);
    if (!resolve(destRoot, target).startsWith(prefix) || basename(target) !== entry.name) continue;

    context.totals.pruned += 1;
    context.log(`prune  ${dest} (was ${target})`);
    run(context, ["unlink", dest], () => unlinkSync(dest));
  }
}

function backupThenLink(src: string, dest: string, context: LinkContext, reason: string): void {
  const backup = nextBackupPath(dest, context.timestamp);
  context.totals.backedUp += 1;
  context.log(`backup ${dest} -> ${backup} (${reason})`);
  run(context, ["mv", dest, backup], () => renameSync(dest, backup));
  link(src, dest, context);
}

function link(src: string, dest: string, context: LinkContext): void {
  context.totals.linked += 1;
  context.log(`link   ${dest} -> ${src}`);
  run(context, ["ln", "-s", src, dest], () => symlinkSync(src, dest));
}

function run(context: LinkContext, command: string[], action: () => void): void {
  if (context.dryRun) {
    context.log(`[dry-run] ${command.map(shellQuote).join(" ")}`);
    return;
  }

  action();
}

function nextBackupPath(dest: string, timestamp: string): string {
  let backup = `${dest}.backup.${timestamp}`;
  let index = 1;

  while (safeLstat(backup)) {
    backup = `${dest}.backup.${timestamp}.${index}`;
    index += 1;
  }

  return backup;
}

function isOwnedLink(target: string, dest: string): boolean {
  const targetPath = resolve(dirname(dest), target);
  const start = safeLstat(targetPath)?.isDirectory() ? targetPath : dirname(targetPath);
  return findOwnerRoot(start) !== null;
}

function isOwnedRoot(root: string): boolean {
  return readOwnerKey(root) === OWNER_KEY;
}

function findOwnerRoot(start: string): string | null {
  let current = resolve(start);

  while (true) {
    if (isOwnedRoot(current)) return current;
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function readOwnerKey(dir: string): string | null {
  const marker = join(dir, OWNER_FILE);
  if (!safeLstat(marker)?.isFile()) return null;
  return readFileSync(marker, "utf8").trim();
}
