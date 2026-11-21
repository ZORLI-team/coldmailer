import { describe, expect, it } from "vitest";
import type { MemoryFlaw } from "./fixtures/memory-mailbox.ts";
import { memoryHarness } from "./fixtures/memory-mailbox.ts";
import {
  describeMailboxContract,
  MAILBOX_CONTRACT_CHECKS,
  runContractCheck,
} from "./test/index.ts";

// The suite itself, against a conforming in-memory adapter: every check passes.
describeMailboxContract(memoryHarness());

/** Each flaw, and the check that must catch it. */
const CAUGHT_BY: Readonly<Record<MemoryFlaw, string>> = {
  "reads-history": "no-history",
  "drops-thread-headers": "reply-in-thread",
  "no-sent-copy": "sent-copy",
  "sent-as-inbox": "own-sends",
  "leaks-secret": "unauthorized",
  "never-expires": "expired",
  "ignores-limit": "paging",
  "trusts-input": "header-injection",
  plaintext: "encrypted",
};

describe("the mailbox contract suite", () => {
  it("AC-F019-4 AC-F020-4 holds the checks every mailbox adapter must pass, with unique ids", () => {
    const ids = MAILBOX_CONTRACT_CHECKS.map((check) => check.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([
      "verify",
      "unauthorized",
      "no-history",
      "changes",
      "paging",
      "expired",
      "rate-limited",
      "unavailable",
      "send",
      "reply-in-thread",
      "sent-copy",
      "own-sends",
      "header-injection",
      "encrypted",
    ]);
  });

  for (const [flaw, id] of Object.entries(CAUGHT_BY) as [MemoryFlaw, string][]) {
    it(`AC-F019-4 AC-F020-4 fails an adapter that ${flaw.replace(/-/g, " ")} (check ${id})`, async () => {
      const check = MAILBOX_CONTRACT_CHECKS.find((entry) => entry.id === id);
      expect(check).toBeDefined();
      if (check === undefined) return;
      await expect(runContractCheck(memoryHarness(flaw), check)).rejects.toThrow();
    });
  }
});
