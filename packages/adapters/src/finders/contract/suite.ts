/**
 * The shared contract every finder adapter passes (CL-TEST-03), run by each
 * adapter's `contract.test.ts` against its fake from @ce/testing: it
 * answers the person's address lower case and only at the domain asked, or
 * null when the provider knows none; a refused key, a busy or silent
 * provider and an unreadable answer become the shared finder error codes;
 * the key never shows in an error.
 */
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { FINDER_ERRORS, type FinderErrorCode } from "../errors.ts";
import type { FinderAdapter } from "../types.ts";

export type FinderContractFailure = "key_refused" | "busy" | "offline" | "garbled";

export interface FinderContractWorld {
  /** The adapter under test, with the fake's key. */
  readonly adapter: FinderAdapter;
  /** The same adapter with a key the fake refuses. */
  readonly withWrongKey: FinderAdapter;
  /** Keys of this world; none may appear in an error. */
  readonly secrets: readonly string[];
  /** Makes the provider know a person's address. */
  know(domain: string, fullName: string, address: string): void;
  /** Makes the next search fail this way. */
  fail(failure: FinderContractFailure): void;
}

async function failureOf(world: FinderContractWorld, call: () => Promise<unknown>) {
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

const FAILURES: readonly [FinderContractFailure, FinderErrorCode][] = [
  ["busy", FINDER_ERRORS.unavailable.code],
  ["offline", FINDER_ERRORS.unavailable.code],
  ["garbled", FINDER_ERRORS.badAnswer.code],
];

const PRIYA = {
  domain: "copperleaf.example",
  firstName: "Priya",
  lastName: "Shah",
  fullName: "Priya Shah",
};

export function runFinderContract(name: string, makeWorld: () => FinderContractWorld): void {
  describe(`${name} finder contract`, () => {
    it("AC-F039-1 answers the person's address lower case, at the domain asked", async () => {
      const world = makeWorld();
      world.know("copperleaf.example", "Priya Shah", "Priya.Shah@Copperleaf.example");
      const found = await world.adapter.find(PRIYA);
      expect(found?.address).toBe("priya.shah@copperleaf.example");
      const confidence = found?.confidence ?? null;
      if (confidence !== null) expect(confidence).toBeGreaterThanOrEqual(0);
    });

    it("AC-F039-1 answers null when the provider knows no address, or one at another domain", async () => {
      const world = makeWorld();
      expect(await world.adapter.find(PRIYA)).toBeNull();
      world.know("copperleaf.example", "Priya Shah", "priya@elsewhere.example");
      expect(await world.adapter.find(PRIYA)).toBeNull();
    });

    it("AC-F039-2 a key the provider refuses is finder.key_refused, and never shown", async () => {
      const world = makeWorld();
      expect(await failureOf(world, () => world.withWrongKey.find(PRIYA))).toBe(
        FINDER_ERRORS.keyRefused.code,
      );
      world.fail("key_refused");
      expect(await failureOf(world, () => world.adapter.find(PRIYA))).toBe(
        FINDER_ERRORS.keyRefused.code,
      );
    });

    for (const [failure, expected] of FAILURES)
      it(`AC-F039-1 a provider that is ${failure} is ${expected}`, async () => {
        const world = makeWorld();
        world.fail(failure);
        expect(await failureOf(world, () => world.adapter.find(PRIYA))).toBe(expected);
      });
  });
}
