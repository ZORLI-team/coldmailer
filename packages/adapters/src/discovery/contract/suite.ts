/**
 * The shared contract every discovery adapter passes (CL-TEST-03), run by
 * each adapter's `contract.test.ts` against its fake from @ce/testing: it
 * answers companies with normalised domains, one per domain, within the
 * limit; a refused key, a busy or silent provider and an unreadable answer
 * become the shared discovery error codes; the key never shows in an error.
 */
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { DISCOVERY_ERRORS, type DiscoveryErrorCode } from "../errors.ts";
import type { DiscoveryAdapter } from "../types.ts";

export type DiscoveryContractFailure = "key_refused" | "busy" | "offline" | "garbled";

export interface DiscoveryContractWorld {
  /** The adapter under test, with the fake's key. */
  readonly adapter: DiscoveryAdapter;
  /** The same adapter with a key the fake refuses. */
  readonly withWrongKey: DiscoveryAdapter;
  /** Keys of this world; none may appear in an error. */
  readonly secrets: readonly string[];
  /** Sets what the provider suggests, as addresses and titles. */
  suggest(results: readonly { url: string; title: string | null }[]): void;
  /** Makes the next search fail this way. */
  fail(failure: DiscoveryContractFailure): void;
}

async function failureOf(world: DiscoveryContractWorld, call: () => Promise<unknown>) {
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

const FAILURES: readonly [DiscoveryContractFailure, DiscoveryErrorCode][] = [
  ["busy", DISCOVERY_ERRORS.unavailable.code],
  ["offline", DISCOVERY_ERRORS.unavailable.code],
  ["garbled", DISCOVERY_ERRORS.badAnswer.code],
];

/** How many companies the checks ask for. */
const ASKED = 4;
const FEW = 5;

export function runDiscoveryContract(name: string, makeWorld: () => DiscoveryContractWorld): void {
  describe(`${name} discovery contract`, () => {
    it("AC-F036-3 answers suggested companies with normalised domains, one per domain, within the limit", async () => {
      const world = makeWorld();
      world.suggest([
        { url: "https://www.Copperleaf.example/about", title: " Copperleaf  Digital " },
        { url: "https://copperleaf.example/careers", title: "Careers" },
        { url: "https://northwind.example", title: null },
        { url: "not a url", title: "Nothing" },
        { url: "https://lumen.example", title: "Lumen Works" },
      ]);
      const found = await world.adapter.search({ text: "agencies on retainers", limit: ASKED });
      expect(found.length).toBeLessThanOrEqual(ASKED);
      expect(new Set(found.map((company) => company.domain)).size).toBe(found.length);
      expect(found.slice(0, 2)).toEqual([
        {
          name: "Copperleaf Digital",
          domain: "copperleaf.example",
          url: "https://www.Copperleaf.example/about",
        },
        { name: null, domain: "northwind.example", url: "https://northwind.example" },
      ]);
      expect(await world.adapter.search({ text: "agencies", limit: 1 })).toHaveLength(1);
    });

    it("AC-F036-3 a key the provider refuses is discovery.key_refused, and never shown", async () => {
      const world = makeWorld();
      const code = await failureOf(world, () =>
        world.withWrongKey.search({ text: "agencies", limit: FEW }),
      );
      expect(code).toBe(DISCOVERY_ERRORS.keyRefused.code);
      world.fail("key_refused");
      expect(await failureOf(world, () => world.adapter.search({ text: "a", limit: FEW }))).toBe(
        DISCOVERY_ERRORS.keyRefused.code,
      );
    });

    for (const [failure, expected] of FAILURES)
      it(`AC-F036-3 a provider that is ${failure} is ${expected}`, async () => {
        const world = makeWorld();
        world.fail(failure);
        const code = await failureOf(world, () =>
          world.adapter.search({ text: "agencies", limit: FEW }),
        );
        expect(code).toBe(expected);
      });
  });
}
