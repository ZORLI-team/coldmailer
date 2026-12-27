/**
 * The review screens' data (F-041): the queue a page at a time, one
 * contact's angle, the campaigns to enrol in (and who holds its company), a persona's
 * calibration, and the decisions, which refresh what they touch.
 */
import { RESEARCH_PROGRESS_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  useApiClient,
  useApplyPersonaProposal,
  useApproveAngle,
  useApproveEmailGroup,
  useDismissPersonaProposal,
  useGetAutoApproval,
  useGetCalibration,
  useGetEmailGroup,
  useGetPersonaResearch,
  useGetProspectDirectory,
  useGetReviewItem,
  useListEmailGroups,
  useMarkCalibrationCompany,
  useRejectAngle,
  useUndoRejection,
  useResearchCompanies,
  useSendBackEmailGroup,
  useStartCalibration,
  useStartEmailGroup,
  useStopEmailGroup,
  useStopPersonaResearch,
  useUndoEmailGroup,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { useEveryCampaign } from "../../lib/every-page.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";
import { useRefresh } from "../../lib/refresh.ts";

export type QueueItem = Schemas.ReviewQueueItem;
export type ReviewItem = Schemas.ReviewItem;
export type EmailGroup = Schemas.EmailGroup;
export type EmailGroups = Schemas.EmailGroups;
export type Calibration = Schemas.Calibration;
export type Proposal = Calibration["proposals"][number];
export type SampleCompany = NonNullable<Calibration["calibration"]>["sample"][number];
export type RejectReason = Schemas.RejectAngleInput["reason"];
export type PersonaResearch = Schemas.PersonaResearch;
export type ResearchBatch = NonNullable<PersonaResearch["batch"]>;

/** The emails that wait for a decision, best fit first, page after page. */
export function useQueue() {
  const client = useApiClient();
  return useNextPages<QueueItem>(["listReviewQueue"], (cursor) =>
    client.call("listReviewQueue", { query: pageFrom(cursor) }),
  );
}

export type Queue = ReturnType<typeof useQueue>;

/** One contact's first email, worded by `campaignId`, or by the campaign an approval would use. */
export function useReviewItem(
  contactId: string | undefined,
  /** `runId` says which of a person's emails, when two personas have one for them (CR-222). */
  query: { runId?: string | undefined; campaignId?: string | undefined } = {},
) {
  const chosen = useWorkspaceChosen();
  return useGetReviewItem(
    {
      path: { contactId: contactId ?? "" },
      query: {
        ...(query.runId === undefined ? {} : { runId: query.runId }),
        ...(query.campaignId === undefined ? {} : { campaignId: query.campaignId }),
      },
    },
    { enabled: chosen && contactId !== undefined },
  );
}

/** The campaigns an approval may enrol in, and the campaign holding the company, if any. */
export function useEnrolChoices(enabled: boolean, companyId: string) {
  const chosen = useWorkspaceChosen() && enabled;
  return {
    campaigns: useEveryCampaign(chosen),
    directory: useGetProspectDirectory({ query: { companyIds: companyId } }, { enabled: chosen }),
  };
}

/** What a decision on a first email changes. */
export const DECIDED = [
  "listReviewQueue",
  "getReviewItem",
  "getEmailGroup",
  "listEmailGroups",
  "getAutoApproval",
] as const;

/** Whether strong emails are approved automatically (CR-241). */
export function useAutoApprovalState() {
  return useGetAutoApproval({}, { enabled: useWorkspaceChosen() });
}

export function useDecisions() {
  const read = useRefresh(...DECIDED);
  // Not awaited: the next email opens at once, while the lists are read again (CR-237).
  const refresh = () => {
    void read();
  };
  return {
    approve: useApproveAngle({ onSuccess: refresh }),
    reject: useRejectAngle({ onSuccess: refresh }),
    undoReject: useUndoRejection({ onSuccess: refresh }),
  };
}

/** First emails that may be approved together (CR-185), and the newest groups. */
export function useEmailGroups() {
  return useListEmailGroups({}, { enabled: useWorkspaceChosen() });
}

/** One group, read again while its emails are being approved or taken back. */
export function useEmailGroup(id: string) {
  return useGetEmailGroup(
    { path: { id } },
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: (query) =>
        ["approving", "undoing"].includes(query.state.data?.status ?? "")
          ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
}

export function useGroupChanges() {
  const refresh = useRefresh(...DECIDED);
  return {
    start: useStartEmailGroup({ onSuccess: refresh }),
    approve: useApproveEmailGroup({ onSettled: refresh }),
    stop: useStopEmailGroup({ onSuccess: refresh }),
    sendBack: useSendBackEmailGroup({ onSuccess: refresh }),
    undo: useUndoEmailGroup({ onSettled: refresh }),
  };
}

export type GroupChanges = ReturnType<typeof useGroupChanges>;

export type Decisions = ReturnType<typeof useDecisions>;

/** A persona's calibration, read again while any sample company is still being researched. */
export function useCalibration(personaId: string) {
  return useGetCalibration(
    { path: { id: personaId } },
    {
      enabled: useWorkspaceChosen(),
      refetchInterval: (query) =>
        query.state.data?.calibration?.sample.some(
          // `waiting` is a task an agent has still to do (CR-186).
          ({ research }) => research === "running" || research === "waiting" || research === null,
        ) === true
          ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
}

export function useCalibrationChanges() {
  const refresh = useRefresh("getCalibration");
  const persona = useRefresh("getCalibration", "getPersona", "listPersonas");
  return {
    start: useStartCalibration({ onSuccess: refresh }),
    mark: useMarkCalibrationCompany({ onSuccess: refresh }),
    apply: useApplyPersonaProposal({ onSuccess: persona }),
    dismiss: useDismissPersonaProposal({ onSuccess: refresh }),
  };
}

export type CalibrationChanges = ReturnType<typeof useCalibrationChanges>;

/** A persona's research beyond calibration (CR-121), read again while a request runs. */
export function usePersonaResearch(personaId: string, enabled = true) {
  return useGetPersonaResearch(
    { path: { id: personaId } },
    {
      enabled: useWorkspaceChosen() && enabled,
      refetchInterval: (query) =>
        query.state.data?.batch?.status === "running" ||
        (query.state.data?.batch?.counts.waiting ?? 0) > 0
          ? RESEARCH_PROGRESS_REFRESH_SECONDS * MS_PER_SECOND
          : false,
    },
  );
}

export function useResearchChanges() {
  const refresh = useRefresh("getPersonaResearch", "getCalibration");
  return {
    start: useResearchCompanies({ onSuccess: refresh }),
    stop: useStopPersonaResearch({ onSuccess: refresh }),
  };
}

export type ResearchChanges = ReturnType<typeof useResearchChanges>;
