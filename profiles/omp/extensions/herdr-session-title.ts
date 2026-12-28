// Keeps Herdr workspace labels aligned with OMP session titles.
// The official Herdr integration owns lifecycle state; this extension owns labels only.
// Label shape: `#<PR> <ticket> <title>`, so the sidebar shows the PR first even when truncated.
// Ticket prefix comes from HERDR_TICKET_PREFIX (default: generic two-to-six-letter prefix).

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const workspaceId = process.env.HERDR_WORKSPACE_ID;
const enabled = process.env.HERDR_ENV === "1" && !!workspaceId;
const reviewPattern = /\breview(?:ing)?\b/i;
const ticketPrefix = process.env.HERDR_TICKET_PREFIX?.trim() || "[A-Z]{2,6}";
const ticketPattern = new RegExp(`\\b${ticketPrefix}-\\d+\\b`, "i");
const labelPrefixPattern = new RegExp(`^(?:#(\\d+)\\s+)?(?:(${ticketPrefix}-\\d+)\\s+)?`, "i");
const closeSuffixPattern = new RegExp(`\\s*\\((?:(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\\s+)?${ticketPrefix}-\\d+\\)\\s*$`, "i");
const leadingTicketPattern = new RegExp(`^${ticketPrefix}-\\d+[\\s:-]*`, "i");
const trunkBranches: Record<string, true> = { "": true, main: true, master: true };

interface PiApi {
  getSessionName(): string | undefined;
  setSessionName(name: string): Promise<void>;
  on(event: "session_start", handler: () => void): void;
  on(event: "agent_end", handler: (event: AgentEndEvent) => void): void;
}

interface AgentEndEvent {
  messages?: unknown[];
}

interface PullRequest {
  number: number;
  title: string;
  headRefName: string;
}

export interface LabelParts {
  pr?: number;
  ticket?: string;
  base: string;
}

function userText(messages: unknown[]): string {
  const parts: string[] = [];

  for (const message of messages) {
    if (
      typeof message !== "object" ||
      message === null ||
      !("role" in message) ||
      message.role !== "user" ||
      !("content" in message)
    ) {
      continue;
    }

    const content = Array.isArray(message.content) ? message.content : [message.content];
    for (const part of content) {
      if (typeof part === "string") {
        parts.push(part);
      } else if (
        typeof part === "object" &&
        part !== null &&
        "type" in part &&
        part.type === "text" &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        parts.push(part.text);
      }
    }
  }

  return parts.join("\n");
}

function fallbackTitle(text: string): string | undefined {
  const cleaned = text
    .replace(/\[Image #[^\]]+\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return;
  if (cleaned.length <= 60) return cleaned;

  return `${cleaned.slice(0, 59).trimEnd()}…`;
}

function reviewTarget(text: string): string | undefined {
  const githubUrl = text.match(/https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/\d+/i)?.[0];
  if (githubUrl) return githubUrl;

  const graphiteUrl = text.match(
    /https:\/\/app\.graphite\.com\/github\/pr\/([^/\s]+)\/([^/?\s]+)\/(\d+)/i,
  );
  if (graphiteUrl) {
    const [, owner, repo, number] = graphiteUrl;
    return `https://github.com/${owner}/${repo}/pull/${number}`;
  }

  return text.match(/\b(?:PR|pull request)\s*#?(\d+)\b/i)?.[1];
}

export function findTicket(text: string): string | undefined {
  return text.match(ticketPattern)?.[0].toUpperCase();
}

/** Drops the ticket reference a PR title repeats once the label already leads with it. */
export function cleanPrTitle(title: string): string {
  return title.replace(closeSuffixPattern, "").replace(leadingTicketPattern, "").trim();
}

/** Splits a label written by `composeLabel` back into parts, so re-labelling never double-prefixes. */
export function parseLabel(label: string): LabelParts {
  const match = label.match(labelPrefixPattern);
  const pr = match?.[1] ? Number(match[1]) : undefined;
  const ticket = match?.[2]?.toUpperCase();

  return { pr, ticket, base: label.slice(match?.[0].length ?? 0).trim() };
}

export function composeLabel({ pr, ticket, base }: LabelParts): string {
  return [pr ? `#${pr}` : undefined, ticket, base].filter(Boolean).join(" ");
}

function isPullRequest(value: unknown): value is PullRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    "number" in value &&
    typeof value.number === "number" &&
    "title" in value &&
    typeof value.title === "string" &&
    "headRefName" in value &&
    typeof value.headRefName === "string"
  );
}

async function run(command: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(command, args, {
      cwd: process.cwd(),
      timeout: 5000,
      maxBuffer: 64 * 1024,
    });
    return stdout.trim();
  } catch {
    return;
  }
}

/** Without a target, resolves the PR of the current branch; trunk branches never have one. */
async function viewPullRequest(target?: string): Promise<PullRequest | undefined> {
  if (!target && trunkBranches[(await run("git", ["branch", "--show-current"])) ?? ""]) return;

  const stdout = await run("gh", [
    "pr",
    "view",
    ...(target ? [target] : []),
    "--json",
    "number,title,headRefName",
  ]);
  if (!stdout) return;

  try {
    const parsed: unknown = JSON.parse(stdout);
    return isPullRequest(parsed) ? parsed : undefined;
  } catch {
    return;
  }
}

export default function (pi: PiApi) {
  if (!enabled || !workspaceId) return;
  const workspace = workspaceId;

  let lastLabel: string | undefined;

  async function syncTitle(messages: unknown[] = []) {
    const text = userText(messages);
    const sessionTitle = pi.getSessionName()?.trim();
    const current = sessionTitle ? parseLabel(sessionTitle) : undefined;
    const reviewing = reviewPattern.test(text);
    const target = reviewing ? reviewTarget(text) : undefined;

    // An explicit review target can switch PRs; otherwise keep the known PR, or pick up the
    // branch PR once it exists (it may be created mid-session).
    const pr = target || !current?.pr ? await viewPullRequest(target) : undefined;

    const base =
      pr && reviewing ? `Review: ${cleanPrTitle(pr.title)}` : current?.base || fallbackTitle(text);
    if (!base) return;

    const ticket =
      (pr && findTicket(`${pr.title} ${pr.headRefName}`)) ?? current?.ticket ?? findTicket(text);
    const label = composeLabel({ pr: pr?.number ?? current?.pr, ticket, base });

    if (label !== sessionTitle) {
      try {
        await pi.setSessionName(label);
      } catch {
        // A sidebar label is still useful if OMP cannot persist its session title.
      }
    }

    if (label === lastLabel) return;

    try {
      await execFileAsync("herdr", ["workspace", "rename", workspace, label], {
        timeout: 5000,
        maxBuffer: 64 * 1024,
      });
      lastLabel = label;
    } catch {
      // Herdr may be shutting down; title sync must not affect the agent turn.
    }
  }

  pi.on("session_start", () => syncTitle());
  pi.on("agent_end", (event) => syncTitle(event.messages ?? []));
}
