/**
 * The review screens' data (F-041): the queue a page at a time, one
 * contact's angle, the campaigns to enrol in (and who holds its company), a persona's
 * calibration, and the decisions, which refresh what they touch.
 */
import {
  useApplyPersonaProposal,
  useApproveAngle,
  useDismissPersonaProposal,
  useGetCalibration,
  useGetProspectDirectory,
  useGetReviewItem,
  useListCampaigns,
  useListReviewQueue,
  useMarkCalibrationCompany,
  useRejectAngle,
  useStartCalibration,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type QueueItem = Schemas.ReviewQueueItem;
export type ReviewItem = Schemas.ReviewItem;
export type Calibration = Schemas.Calibration;
export type Proposal = Calibration["proposals"][number];
export type SampleCompany = NonNullable<Calibration["calibration"]>["sample"][number];
export type RejectReason = Schemas.RejectAngleInput["reason"];

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useQueuePage(offset: number | null, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useListReviewQueue(
    { query: offset === null ? {} : { offset } },
    { enabled: chosen && enabled },
  );
}

export function useReviewItem(contactId: string | undefined) {
  const chosen = useWorkspaceChosen();
  return useGetReviewItem(
    { path: { contactId: contactId ?? "" } },
    { enabled: chosen && contactId !== undefined },
  );
}

/** The campaigns an approval may enrol in, and the campaign holding the company, if any. */
export function useEnrolChoices(enabled: boolean, companyId: string) {
  const chosen = useWorkspaceChosen() && enabled;
  return {
    campaigns: useListCampaigns({}, { enabled: chosen }),
    directory: useGetProspectDirectory({ query: { companyIds: companyId } }, { enabled: chosen }),
  };
}

function useRefresh(...keys: string[]) {
  const queryClient = useQueryClient();
  return () => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useDecisions() {
  const refresh = useRefresh("listReviewQueue", "getReviewItem");
  return {
    approve: useApproveAngle({ onSuccess: refresh }),
    reject: useRejectAngle({ onSuccess: refresh }),
  };
}

export type Decisions = ReturnType<typeof useDecisions>;

export function useCalibration(personaId: string) {
  return useGetCalibration({ path: { id: personaId } }, { enabled: useWorkspaceChosen() });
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
