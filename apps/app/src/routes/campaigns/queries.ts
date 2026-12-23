/**
 * The campaign screens' data (F-042): the workspace's campaigns, one
 * campaign with its launch checks, its enrolments, what a campaign is made
 * of (personas, offers, sequences, mailboxes), the do-not-contact list,
 * stuck sends, and the changes (archiving too, T-080), which refresh what
 * they touch once they land.
 */
import {
  useArchiveCampaign,
  useCreateCampaign,
  useGetCampaign,
  useImportDoNotContact,
  useSuppressPerson,
  useLaunchCampaign,
  useListCampaignEnrollments,
  useListDoNotContact,
  useListMailboxes,
  useListStuckSends,
  usePauseCampaign,
  useRemoveDoNotContact,
  useResumeCampaign,
  useSettleStuckSend,
  useUpdateCampaign,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import {
  useEveryCampaign,
  useEveryOffer,
  useEveryPersona,
  useEverySequence,
} from "../../lib/every-page.ts";

export type Campaign = Schemas.Campaign;
export type CampaignSummary = Schemas.CampaignSummary;
export type CampaignInput = Schemas.CampaignInput;
export type LaunchCheck = Schemas.CampaignLaunchCheck;
export type StuckSend = Schemas.StuckSend;

function useRefresh(...keys: string[]) {
  const queryClient = useQueryClient();
  return () => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useCampaigns() {
  return useEveryCampaign();
}

export function useCampaign(id: string) {
  return useGetCampaign({ path: { id } }, { enabled: useWorkspaceChosen() });
}

export function useCampaignEnrolments(id: string) {
  return useListCampaignEnrollments({ path: { id } }, { enabled: useWorkspaceChosen() });
}

/** What a campaign ties together: personas, offers, sequences and mailboxes to pick from. */
export function useCampaignParts() {
  const enabled = useWorkspaceChosen();
  return {
    personas: useEveryPersona(false, enabled),
    offers: useEveryOffer(false, enabled),
    sequences: useEverySequence(false, enabled),
    mailboxes: useListMailboxes({}, { enabled }),
  };
}

export function useCampaignChanges() {
  const refresh = useRefresh("listCampaigns", "getCampaign", "listCampaignEnrollments");
  return {
    create: useCreateCampaign({ onSuccess: refresh }),
    update: useUpdateCampaign({ onSuccess: refresh }),
    launch: useLaunchCampaign({ onSuccess: refresh }),
    pause: usePauseCampaign({ onSuccess: refresh }),
    resume: useResumeCampaign({ onSuccess: refresh }),
    archive: useArchiveCampaign({ onSuccess: refresh }),
  };
}

export type CampaignChanges = ReturnType<typeof useCampaignChanges>;

export function useDoNotContact() {
  return useListDoNotContact({}, { enabled: useWorkspaceChosen() });
}

export function useDoNotContactChanges() {
  const refresh = useRefresh("listDoNotContact");
  return {
    add: useImportDoNotContact({ onSuccess: refresh }),
    remove: useRemoveDoNotContact({ onSuccess: refresh }),
    suppress: useSuppressPerson(),
  };
}

export type DoNotContactChanges = ReturnType<typeof useDoNotContactChanges>;

/** The stuck sends (Needs a look) of a thread or of idempotency keys. */
export function useStuckSends(query: { threadId?: string; keys?: string }, enabled = true) {
  const chosen = useWorkspaceChosen();
  const asked = query.threadId !== undefined || (query.keys ?? "") !== "";
  return useListStuckSends({ query }, { enabled: chosen && enabled && asked });
}

export function useSettleStuck() {
  const refresh = useRefresh(
    "listStuckSends",
    "listCampaignEnrollments",
    "listEnrollments",
    "getThread",
    "getDraft",
  );
  return useSettleStuckSend({ onSuccess: refresh });
}
