/**
 * Keeping a score when nothing it rests on changed (CR-178). A model may
 * answer a little differently each time it reads the same pages, so a
 * company researched again could cross the persona's threshold for no
 * reason a person can see. Each model score is saved with a hash of what
 * decided it: the pages' text and the persona as the extraction prompt
 * showed them, the persona version, the imported facts, the site signals,
 * the model and both prompts' versions. A later run with the same hash
 * keeps the score and its reason. The hard rules still run first.
 */
import type { FitSiteSignals } from "@ce/core/fit";
import type { companies } from "@ce/db";
import { sha256Hex } from "../../workflows/research/fetch/cache.ts";
import { FIT_SCORE_PROMPT_VERSION } from "./prompts/score-v2.ts";
import type { FitRow } from "./store.ts";

type CompanyRow = typeof companies.$inferSelect;

/** What the extraction read and who answered it. */
export interface ReadBasis {
  /** SHA-256 of the message the extraction sent: the pages' text and the persona's focus. */
  readonly readHash?: string | undefined;
  readonly model: string;
  readonly provider: string;
  readonly promptVersion: string;
}

/** The hash of all that decides a model score, or null when it is not known. */
export async function inputsHashOf(
  read: ReadBasis | null,
  personaVersion: number,
  company: Pick<CompanyRow, "name" | "domain" | "employees" | "industry" | "location">,
  siteSignals: FitSiteSignals | null,
): Promise<string | null> {
  if (read?.readHash === undefined) return null;
  // The reason may name an own signal (CR-180), so a new name asks again. Left out when none
  // was seen, so scores saved before still match.
  const ownNames = (siteSignals?.present ?? []).flatMap((code) => siteSignals?.names?.[code] ?? []);
  return await sha256Hex(
    JSON.stringify([
      read.readHash,
      read.provider,
      read.model,
      read.promptVersion,
      FIT_SCORE_PROMPT_VERSION,
      personaVersion,
      company.name,
      company.domain,
      company.employees,
      company.industry,
      company.location,
      siteSignals?.present ?? null,
      ...(ownNames.length === 0 ? [] : [ownNames]),
    ]),
  );
}

/** A model score an earlier run gave, to keep instead of asking again. */
export interface KeptScore {
  readonly score: number;
  readonly reason: string;
  readonly model: string;
  readonly provider: string;
  readonly promptVersion: string;
}

/** The score to keep: the model's own, from the same inputs; null otherwise. */
export function keptScoreOf(existing: FitRow | null, inputsHash: string | null): KeptScore | null {
  if (existing === null || inputsHash === null || existing.inputsHash !== inputsHash) return null;
  const { source, score, reason, model, provider, promptVersion } = existing;
  if (source !== "model" || score === null) return null;
  if (model === null || provider === null || promptVersion === null) return null;
  return { score, reason, model, provider, promptVersion };
}
