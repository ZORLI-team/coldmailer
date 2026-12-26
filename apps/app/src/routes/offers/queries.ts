/**
 * The offer screens' data (F-033): the workspace's offers, one offer at a
 * version with its approved answers, and the changes (create, save a
 * version, have the agent draft from a product page, add or remove an
 * approved answer), which refresh what they touch once they land.
 */
import {
  useAddApprovedAnswer,
  useCreateOffer,
  useGetOffer,
  useRemoveApprovedAnswer,
  useSaveOfferVersion,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { useEveryOffer } from "../../lib/every-page.ts";
import { useRefresher } from "../../lib/refresh.ts";

export type Offer = Schemas.Offer;
export type OfferSummary = Schemas.OfferSummary;
export type OfferInput = Schemas.OfferInput;
export type ApprovedAnswer = Schemas.ApprovedAnswer;

export function useOffers(archived = false) {
  return useEveryOffer(archived);
}

export function useOffer(id: string, version: number | undefined, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useGetOffer(
    { path: { id }, query: version === undefined ? {} : { version } },
    { enabled: chosen && enabled },
  );
}

export function useOfferChanges() {
  const refresh = useRefresher();
  return {
    create: useCreateOffer({ onSuccess: refresh("listOffers") }),
    save: useSaveOfferVersion({ onSuccess: refresh("listOffers", "getOffer") }),
    addAnswer: useAddApprovedAnswer({ onSuccess: refresh("getOffer") }),
    removeAnswer: useRemoveApprovedAnswer({ onSuccess: refresh("getOffer") }),
  };
}

export type OfferChanges = ReturnType<typeof useOfferChanges>;
