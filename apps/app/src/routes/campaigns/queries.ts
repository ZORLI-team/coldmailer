/**
 * The campaign screens' data (F-042): the workspace's campaigns, one
 * campaign with its launch checks, its enrolments, what a campaign is made
 * of (personas, offers, sequences, mailboxes), the do-not-contact list,
 * stuck sends, people added since research (CR-175), and the changes (archiving too, T-080), which refresh what
 * they touch once they land.
 */
import {
  useArchiveCampaign,
  useApiClient,
  useCountCampaignEnrollments,
  useCreateCampaign,
  useGetCampaign,
  useImportDoNotContact,
  useSuppressPerson,
  useLaunchCampaign,
  useListMailboxes,
  useListNewPeople,
  useListStuckSends,
  usePauseCampaign,
  useRemoveDoNotContact,
  useResumeCampaign,
  useSettleStuckSend,
  useUpdateCampaign,
  useWriteFirstEmails,
  type Schemas,
} from "@ce/client";
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import {
  useEveryCampaign,
  useEveryOffer,
  useEveryPersona,
  useEverySequence,
} from "../../lib/every-page.ts";
import { useRefresh } from "../../lib/refresh.ts";

export type Campaign = Schemas.Campaign;
export type CampaignSummary = Schemas.CampaignSummary;
export type CampaignInput = Schemas.CampaignInput;
export type CampaignEnrolment = Schemas.Enrolment;
export type LaunchCheck = Schemas.CampaignLaunchCheck;
export type StuckSend = Schemas.StuckSend;
export type NewPerson = Schemas.NewPeople["items"][number];

export function useCampaigns() {
  return useEveryCampaign();
}

export function useCampaign(id: string) {
  return useGetCampaign({ path: { id } }, { enabled: useWorkspaceChosen() });
}

export function useCampaignEnrolments(id: string) {
  const client = useApiClient();
  return useNextPages<CampaignEnrolment>(["listCampaignEnrollments", id], (cursor) =>
    client.call("listCampaignEnrollments", {
      path: { id },
      query: pageFrom(cursor),
    }),
  );
}

/** All of a campaign's contacts, counted where they are, and its stuck sends (CR-204). */
export function useContactCounts(id: string) {
  return useCountCampaignEnrollments({ path: { id } }, { enabled: useWorkspaceChosen() });
}

/** People added to the persona's researched companies (CR-175), read again while first emails are asked for or written. */
export function useNewPeople(personaId: string, asked: boolean) {
  return useListNewPeople(
    { path: { id: personaId } },
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: ({ state }) =>
        asked || state.data?.items.some(({ blocked }) => blocked === "writing") === true
          ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
}

export function useFirstEmails() {
  return useWriteFirstEmails({ onSuccess: useRefresh("listNewPeople", "listReviewQueue") });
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

/** What a changed campaign, or a contact stopped in it, makes out of date. */
export const CAMPAIGN_CHANGED = [
  "listCampaigns",
  "getCampaign",
  "listCampaignEnrollments",
  "countCampaignEnrollments",
] as const;

export function useCampaignChanges() {
  const refresh = useRefresh(...CAMPAIGN_CHANGED);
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

export type DoNotContactDomain = Schemas.DoNotContactPage["items"][number];

export function useDoNotContact() {
  const client = useApiClient();
  return useNextPages<DoNotContactDomain>(["listDoNotContact"], (cursor) =>
    client.call("listDoNotContact", { query: pageFrom(cursor) }),
  );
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
    "countCampaignEnrollments",
    "listEnrollments",
    "getThread",
    "getDraft",
  );
  return useSettleStuckSend({ onSuccess: refresh });
}
