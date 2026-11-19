// T-056: the Microsoft 365 adapter against the shared mailbox contract
// suite, over the fake Graph from @ce/testing (AC-F044-4, CL-TEST-03).
import { describe, it } from "vitest";
import { MAILBOX_CONTRACT_CHECKS, runContractCheck } from "../contract/test/index.ts";
import { graphHarness } from "./fixtures/graph-world.ts";

describe("Microsoft 365 mailbox contract", () => {
  for (const check of MAILBOX_CONTRACT_CHECKS)
    it(`AC-F044-4 ${check.id}: ${check.title}`, () => runContractCheck(graphHarness(), check));
});
