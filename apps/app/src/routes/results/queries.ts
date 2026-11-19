/**
 * The results screens' data (F-043): the rates of one campaign (or every
 * one) over a period, the campaigns to choose from, and the threads behind
 * one result with the names of their contacts and companies.
 */
import {
  useGetProspectDirectory,
  useGetResults,
  useListCampaigns,
  useListResultThreads,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";

export type Results = Schemas.Results;
export type ResultGroup = Schemas.ResultGroup;
export type ResultModelGroup = Schemas.ResultModelGroup;
export type ResultThread = Schemas.ResultThread;
export type Dimension = "total" | "persona" | "angle" | "step" | "mailbox" | "model";
export type RateMeasure = "sent" | "replied" | "positive" | "unsubscribed";
export type Measure = RateMeasure | "drafts" | "unedited";

/** What the results show: a campaign (or every one) and a period in days. */
export interface Period {
  campaign?: string | undefined;
  days?: number | undefined;
}

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

const queryOf = (period: Period) => ({
  ...(period.campaign === undefined ? {} : { campaignId: period.campaign }),
  ...(period.days === undefined ? {} : { days: period.days }),
});

export function useResults(period: Period) {
  return useGetResults({ query: queryOf(period) }, { enabled: useWorkspaceChosen() });
}

export function useCampaignChoices() {
  return useListCampaigns({}, { enabled: useWorkspaceChosen() });
}

export function useResultThreads(
  period: Period,
  group: { dimension: Dimension; key: string; measure: Measure },
  offset: number,
) {
  return useListResultThreads(
    {
      query: {
        ...queryOf(period),
        dimension: group.dimension,
        key: group.key,
        measure: group.measure,
        offset,
      },
    },
    { enabled: useWorkspaceChosen() },
  );
}

/** The names of the contacts and companies on a page of threads. */
export function useNames(threads: readonly ResultThread[] | undefined) {
  const ids = (pick: (thread: ResultThread) => string | null) =>
    [...new Set((threads ?? []).flatMap((thread) => pick(thread) ?? []))].join(",");
  const contactIds = ids((thread) => thread.contactId);
  const companyIds = ids((thread) => thread.companyId);
  return useGetProspectDirectory(
    { query: { contactIds, companyIds } },
    { enabled: useWorkspaceChosen() && (contactIds !== "" || companyIds !== "") },
  );
}
