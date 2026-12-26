/**
 * The rejected companies' data (F-038, CR-139): the companies fit scoring
 * rejected, a page at a time, and moving one back for a persona, which
 * researches it again so its people reach review.
 */
import { useApiClient, useMoveBackCompany, type Schemas } from "@ce/client";
import { pageFrom, useNextPages } from "../../../lib/next-pages.ts";
import { useRefresh } from "../../../lib/refresh.ts";

export type RejectedCompany = Schemas.RejectedCompany;

/** The rejected companies, newest first, page after page. */
export function useRejectedPages() {
  const client = useApiClient();
  return useNextPages<RejectedCompany>(["listRejectedCompanies"], (cursor) =>
    client.call("listRejectedCompanies", { query: pageFrom(cursor) }),
  );
}

/** What a company moved back changes. */
export const MOVED_BACK = [
  "listRejectedCompanies",
  "listReviewQueue",
  "listCompanies",
  "countPlaces",
  "getCompany",
  "getCompanyFit",
] as const;

export function useMoveBack() {
  return useMoveBackCompany({ onSuccess: useRefresh(...MOVED_BACK) });
}
