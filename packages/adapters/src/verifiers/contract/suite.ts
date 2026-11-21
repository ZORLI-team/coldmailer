/**
 * The shared contract every verifier adapter passes (CL-TEST-03), run by
 * each adapter's `contract.test.ts` against its fake from @ce/testing: a
 * mailbox the provider confirms is `valid`, one it cannot settle (a
 * catch-all domain, an unknown answer) is `risky`, one it rejects is
 * `invalid`; a refused key, a busy or silent provider and an unreadable
 * answer become the shared verifier error codes; the key never shows in an
 * error.
 */
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { VERIFIER_ERRORS, type VerifierErrorCode } from "../errors.ts";
import type { VerifierAdapter, VerifierVerdict } from "../types.ts";

export type VerifierContractFailure = "key_refused" | "busy" | "offline" | "garbled";

export interface VerifierContractWorld {
  /** The adapter under test, with the fake's key. */
  readonly adapter: VerifierAdapter;
  /** The same adapter with a key the fake refuses. */
  readonly withWrongKey: VerifierAdapter;
  /** Keys of this world; none may appear in an error. */
  readonly secrets: readonly string[];
  /** Makes the provider answer this verdict for the address. */
  answer(address: string, verdict: VerifierVerdict): void;
  /** Makes the next check fail this way. */
  fail(failure: VerifierContractFailure): void;
}

async function failureOf(world: VerifierContractWorld, call: () => Promise<unknown>) {
  try {
    await call();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(AppError);
    if (!(error instanceof AppError)) return null;
    const shown = `${error.message} ${JSON.stringify(error.toJSON())}`;
    for (const secret of world.secrets) expect(shown).not.toContain(secret);
    return error.code;
  }
  return null;
}

const FAILURES: readonly [VerifierContractFailure, VerifierErrorCode][] = [
  ["busy", VERIFIER_ERRORS.unavailable.code],
  ["offline", VERIFIER_ERRORS.unavailable.code],
  ["garbled", VERIFIER_ERRORS.badAnswer.code],
];

const ADDRESS = "maya@fieldnotedesign.example";

export function runVerifierContract(name: string, makeWorld: () => VerifierContractWorld): void {
  describe(`${name} verifier contract`, () => {
    for (const verdict of ["valid", "risky", "invalid"] as const)
      it(`AC-F039-2 answers ${verdict} when the provider says so`, async () => {
        const world = makeWorld();
        world.answer(ADDRESS, verdict);
        expect((await world.adapter.verify(ADDRESS)).verdict).toBe(verdict);
      });

    it("AC-F039-2 a key the provider refuses is verifier.key_refused, and never shown", async () => {
      const world = makeWorld();
      expect(await failureOf(world, () => world.withWrongKey.verify(ADDRESS))).toBe(
        VERIFIER_ERRORS.keyRefused.code,
      );
      world.fail("key_refused");
      expect(await failureOf(world, () => world.adapter.verify(ADDRESS))).toBe(
        VERIFIER_ERRORS.keyRefused.code,
      );
    });

    for (const [failure, expected] of FAILURES)
      it(`AC-F039-2 a provider that is ${failure} is ${expected}`, async () => {
        const world = makeWorld();
        world.fail(failure);
        expect(await failureOf(world, () => world.adapter.verify(ADDRESS))).toBe(expected);
      });
  });
}
