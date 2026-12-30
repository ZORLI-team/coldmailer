/**
 * The results screens' data (F-043): the rates of one campaign (or every
 * one) over a period, the campaigns to choose from, and the threads behind
 * one result with the names of their contacts and companies.
 */
import { useApiClient, useGetResults, type Schemas } from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { useEveryCampaign } from "../../lib/every-page.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";

export type Results = Schemas.Results;
export type ResultGroup = Schemas.ResultGroup;
export type ResultWonGroup = Schemas.ResultWonGroup;
export type ResultModelGroup = Schemas.ResultModelGroup;
export type ResultThread = Schemas.ResultThread;
export type Dimension =
  "total" | "persona" | "angle" | "why_now" | "subject" | "step" | "mailbox" | "model";
export type RateMeasure = "sent" | "replied" | "positive" | "unsubscribed" | "bounced" | "meetings";
export type Measure = RateMeasure | "drafts" | "unedited";

/** What the results show: a campaign (or every one) and a period in days. */
export interface Period {
  campaign?: string | undefined;
  days?: number | undefined;
}

const queryOf = (period: Period) => ({
  ...(period.campaign === undefined ? {} : { campaignId: period.campaign }),
  ...(period.days === undefined ? {} : { days: period.days }),
});

export function useResults(period: Period) {
  return useGetResults({ query: queryOf(period) }, { enabled: useWorkspaceChosen() });
}

export function useCampaignChoices() {
  return useEveryCampaign();
}

export function useResultThreads(
  period: Period,
  { dimension, key, measure }: { dimension: Dimension; key: string; measure: Measure },
) {
  const client = useApiClient();
  const query = { ...queryOf(period), dimension, key, measure };
  return useNextPages<ResultThread>(["listResultThreads", query], (cursor) =>
    client.call("listResultThreads", { query: { ...query, ...pageFrom(cursor) } }),
  );
}
