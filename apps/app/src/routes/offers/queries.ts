/**
 * The offer screens' data (F-033): the workspace's offers, one offer at a
 * version with its approved answers, and the changes (create, save a
 * version, have the agent draft from a product page, add or remove an
 * approved answer), which refresh what they touch once they land.
 */
import {
  useAddApprovedAnswer,
  useCreateOffer,
  useDraftOffer,
  useGetOffer,
  useListOffers,
  useRemoveApprovedAnswer,
  useSaveOfferVersion,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Offer = Schemas.Offer;
export type OfferSummary = Schemas.OfferSummary;
export type OfferInput = Schemas.OfferInput;
export type ApprovedAnswer = Schemas.ApprovedAnswer;

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useOffers(archived = false) {
  return useListOffers(archived ? { query: { archived: "true" } } : {}, {
    enabled: useWorkspaceChosen(),
  });
}

export function useOffer(id: string, version: number | undefined, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useGetOffer(
    { path: { id }, query: version === undefined ? {} : { version } },
    { enabled: chosen && enabled },
  );
}

export function useOfferChanges() {
  const queryClient = useQueryClient();
  const refresh =
    (...keys: string[]) =>
    () =>
      Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  return {
    create: useCreateOffer({ onSuccess: refresh("listOffers") }),
    save: useSaveOfferVersion({ onSuccess: refresh("listOffers", "getOffer") }),
    draft: useDraftOffer(),
    addAnswer: useAddApprovedAnswer({ onSuccess: refresh("getOffer") }),
    removeAnswer: useRemoveApprovedAnswer({ onSuccess: refresh("getOffer") }),
  };
}

export type OfferChanges = ReturnType<typeof useOfferChanges>;
