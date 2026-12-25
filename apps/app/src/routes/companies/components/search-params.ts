/** What the companies list keeps in its address (CR-204): the stage. Read before the screen is loaded. */
import { COMPANY_STAGES, type CompanyStage } from "../../../components/places/stage-lists.ts";

export interface CompaniesSearch {
  readonly stage?: CompanyStage | undefined;
}

export function parseCompaniesSearch(search: Record<string, unknown>): CompaniesSearch {
  return { stage: COMPANY_STAGES.find((stage) => stage === search["stage"]) };
}
