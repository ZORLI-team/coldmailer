/**
 * The rejected companies' data (F-038, CR-139): the companies fit scoring
 * rejected, a page at a time, and moving one back for a persona, which
 * researches it again so its people reach review.
 */
import { useListRejectedCompanies, useMoveBackCompany, type Schemas } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { pageFrom } from "../../../lib/next-pages.ts";

export type RejectedCompany = Schemas.RejectedCompany;

/** One page: the first, or the one after `cursor`. */
export function useRejectedPage(cursor: string | null, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useListRejectedCompanies({ query: pageFrom(cursor) }, { enabled: chosen && enabled });
}

export function useMoveBack() {
  const queryClient = useQueryClient();
  return useMoveBackCompany({
    onSuccess: () =>
      Promise.all(
        [
          "listRejectedCompanies",
          "listReviewQueue",
          "listCompanies",
          "countPlaces",
          "getCompany",
          "getCompanyFit",
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
  });
}
