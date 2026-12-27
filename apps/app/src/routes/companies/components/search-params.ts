/** What the companies list keeps in its address (CR-204): the stage, or the import whose companies it shows (CR-247). Read before the screen is loaded. */
import { COMPANY_STAGES, type CompanyStage } from "../../../components/places/stage-lists.ts";

/** An import's id; the API checks the rest. */
const IMPORT = /^cor_\w+$/;

export interface CompaniesSearch {
  readonly stage?: CompanyStage | undefined;
  readonly import?: string | undefined;
}

export function parseCompaniesSearch(search: Record<string, unknown>): CompaniesSearch {
  const from = search["import"];
  return {
    stage: COMPANY_STAGES.find((stage) => stage === search["stage"]),
    ...(typeof from === "string" && IMPORT.test(from) ? { import: from } : {}),
  };
}
