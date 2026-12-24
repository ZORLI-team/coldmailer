/**
 * Which own site signals a first email may cite (CR-180), read when the
 * email is written and not only when the page was: a signal a person has
 * since turned off, edited or removed is left out of the evidence, though
 * the run that saw it kept its quote.
 */
import { isOwnSignalId } from "@ce/core/site-signals";
import type { ScopedRepository } from "@ce/db";
import { isSignalSupport, ownSignalSupports } from "../../../workflows/research/signals.ts";
import { ownSignalsOf } from "./store.ts";

/** The names of the own signals an email may cite now, by what their evidence `supports`. */
export async function citableSignals(
  repository: ScopedRepository,
): Promise<ReadonlyMap<string, string>> {
  return new Map(
    (await ownSignalsOf(repository))
      .filter((row) => row.inFirstEmails)
      .map((row) => [ownSignalSupports(row), row.name]),
  );
}

/** Whether evidence that `supports` this may be cited: anything but an own signal not citable now. */
export function mayCite(supports: string, citable: ReadonlyMap<string, string>): boolean {
  const code = supports.split(":")[1] ?? "";
  return !isSignalSupport(supports) || !isOwnSignalId(code) || citable.has(supports);
}
