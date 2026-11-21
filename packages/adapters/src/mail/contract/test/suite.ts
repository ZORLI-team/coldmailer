/**
 * The shared mailbox contract suite (AC-F019-4, AC-F020-4, and Microsoft's
 * in T-056). Each mail adapter's contract test calls
 * `describeMailboxContract(harness)` with a harness over its fake from
 * @ce/testing; every check runs in a fresh world.
 */
import { describe, it } from "vitest";
import type { ContractCheck } from "./check.ts";
import type { MailboxContractHarness } from "./harness.ts";
import { READ_CHECKS } from "./read-checks.ts";
import { SEND_CHECKS } from "./send-checks.ts";

/** Every check, in the order the suite runs them. */
export const MAILBOX_CONTRACT_CHECKS: readonly ContractCheck[] = Object.freeze([
  ...READ_CHECKS,
  ...SEND_CHECKS,
]);

/** Runs one check in a fresh world, closing the adapter and the fake afterwards. */
export async function runContractCheck(
  harness: MailboxContractHarness,
  check: ContractCheck,
): Promise<void> {
  const world = await harness.setup();
  try {
    await check.run(world, harness);
  } finally {
    await world.adapter.close();
    await world.close();
  }
}

/** Registers the suite for one adapter. */
export function describeMailboxContract(harness: MailboxContractHarness): void {
  describe(`${harness.name} mailbox contract`, () => {
    for (const check of MAILBOX_CONTRACT_CHECKS)
      it(`${check.id}: ${check.title}`, () => runContractCheck(harness, check));
  });
}
