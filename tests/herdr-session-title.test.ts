import { describe, expect, it, vi } from "vitest";

// The extension reads HERDR_TICKET_PREFIX at module load; set it before importing.
vi.hoisted(() => {
  process.env.HERDR_TICKET_PREFIX = "ABC";
});

import {
  cleanPrTitle,
  composeLabel,
  findTicket,
  parseLabel,
} from "../profiles/omp/extensions/herdr-session-title";

describe("herdr session labels", () => {
  it("re-labelling a prefixed title keeps one prefix", () => {
    const label = "#18128 ABC-31585 Review: Fail the build when a config write skips the lock";
    const parts = parseLabel(label);

    expect(parts).toEqual({
      pr: 18128,
      ticket: "ABC-31585",
      base: "Review: Fail the build when a config write skips the lock",
    });
    expect(composeLabel(parts)).toBe(label);
  });

  it("drops the ticket a PR title repeats once it leads the label", () => {
    expect(
      cleanPrTitle(
        "[frontend] Show the config-lock reason once on every screen it refuses (Close ABC-32047)",
      ),
    ).toBe("[frontend] Show the config-lock reason once on every screen it refuses");
    expect(cleanPrTitle("ABC-31550 Let users remove a disconnected calendar's upcoming meetings")).toBe(
      "Let users remove a disconnected calendar's upcoming meetings",
    );
    expect(cleanPrTitle("Fail the build (see ABC-1) when a config write skips the lock")).toBe(
      "Fail the build (see ABC-1) when a config write skips the lock",
    );
  });

  it("finds the ticket in a lowercase branch name", () => {
    expect(findTicket("Fix sync retry user/abc-31987-store-overrides")).toBe("ABC-31987");
    expect(findTicket("Bump to UTF-8 output")).toBeUndefined();
  });

  it("omits missing parts without stray spaces", () => {
    expect(composeLabel({ ticket: "ABC-1", base: "Investigate sync retry" })).toBe(
      "ABC-1 Investigate sync retry",
    );
    expect(composeLabel({ pr: 7, base: "Fix sync retry" })).toBe("#7 Fix sync retry");
  });
});
