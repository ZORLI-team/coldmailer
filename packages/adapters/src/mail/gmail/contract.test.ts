// T-025: the Gmail adapter against the shared mailbox contract suite, over
// the fake Gmail from @ce/testing (AC-F019-4, CL-TEST-03).
import { describe, it } from "vitest";
import { MAILBOX_CONTRACT_CHECKS, runContractCheck } from "../contract/test/index.ts";
import { gmailHarness } from "./fixtures/gmail-world.ts";

describe("Gmail mailbox contract", () => {
  for (const check of MAILBOX_CONTRACT_CHECKS)
    it(`AC-F019-4 ${check.id}: ${check.title}`, () => runContractCheck(gmailHarness(), check));
});
