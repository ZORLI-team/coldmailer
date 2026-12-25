/**
 * What decided a company's fit, as one hash: the answers research gave, the
 * persona version, the imported facts and the site signals. A step that runs
 * again for the same run changes nothing while the hash is the same; a task
 * that was reopened gives the run new answers, and those are scored.
 */
import type { FitSiteSignals } from "@ce/core/fit";
import type { companies } from "@ce/db";
import { sha256Hex } from "../../workflows/research/fetch/cache.ts";

type CompanyRow = typeof companies.$inferSelect;

/** What research answered. */
export interface ReadBasis {
  /** SHA-256 of the answers to the persona's rules, and of why a person turned the company down. */
  readonly readHash: string;
}

/** The hash of all that decides a fit, or null when nobody researched the company. */
export async function inputsHashOf(
  read: ReadBasis | null,
  personaVersion: number,
  company: Pick<CompanyRow, "name" | "domain" | "employees" | "industry" | "location">,
  siteSignals: FitSiteSignals | null,
): Promise<string | null> {
  if (read === null) return null;
  // The reason may name an own signal (CR-180), so a new name scores again.
  const ownNames = (siteSignals?.present ?? []).flatMap((code) => siteSignals?.names?.[code] ?? []);
  return await sha256Hex(
    JSON.stringify([
      read.readHash,
      personaVersion,
      company.name,
      company.domain,
      company.employees,
      company.industry,
      company.location,
      siteSignals?.present ?? null,
      ownNames,
    ]),
  );
}
