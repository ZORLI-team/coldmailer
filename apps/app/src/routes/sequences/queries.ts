/**
 * The sequence screens' data (F-032): the workspace's sequences, one
 * sequence at a version, its enrolments, the mailboxes to send from, the
 * workspace's send window and compliance footer, and the changes, which refresh what they touch
 * once they land.
 */
import {
  useCreateSequence,
  useEnrolContact,
  useGetSequence,
  useGetSetting,
  useListEnrollments,
  useListMailboxes,
  useListSequences,
  useSaveSequenceVersion,
  useStopEnrollment,
  useUpdateSetting,
  type Schemas,
} from "@ce/client";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { useQueryClient } from "@tanstack/react-query";

export type Sequence = Schemas.Sequence;
export type SequenceSummary = Schemas.SequenceSummary;
export type Enrolment = Schemas.Enrolment;
export type Mailbox = Schemas.Mailbox;

/** The workspace settings section of the send window (`apps/api/src/features/sequences/settings.ts`). */
export const SEND_WINDOW_SECTION = "send_window";

/** The workspace settings section of the compliance footer used outside campaigns (CR-123, FLOW-2). */
export const COMPLIANCE_FOOTER_SECTION = "compliance_footer";

function useWorkspaceChosen(): boolean {
  return useSaaSWorkspaces().currentWorkspace !== null;
}

export function useSequences(archived = false) {
  return useListSequences(archived ? { query: { archived: "true" } } : {}, {
    enabled: useWorkspaceChosen(),
  });
}

export function useSequence(id: string, version: number | undefined, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useGetSequence(
    { path: { id }, query: version === undefined ? {} : { version } },
    { enabled: chosen && enabled },
  );
}

export function useEnrolments(id: string) {
  return useListEnrollments({ path: { id } }, { enabled: useWorkspaceChosen() });
}

export function useSendingMailboxes() {
  return useListMailboxes({}, { enabled: useWorkspaceChosen() });
}

export function useSendWindow() {
  return useGetSetting(
    { path: { section: SEND_WINDOW_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useComplianceFooter() {
  return useGetSetting(
    { path: { section: COMPLIANCE_FOOTER_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useSequenceChanges() {
  const queryClient = useQueryClient();
  const refresh =
    (...keys: string[]) =>
    () =>
      Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
  return {
    create: useCreateSequence({ onSuccess: refresh("listSequences") }),
    save: useSaveSequenceVersion({ onSuccess: refresh("listSequences", "getSequence") }),
    enrol: useEnrolContact({ onSuccess: refresh("listEnrollments") }),
    stop: useStopEnrollment({ onSuccess: refresh("listEnrollments") }),
    saveWindow: useUpdateSetting({ onSuccess: refresh("getSetting") }),
    saveSetting: useUpdateSetting({ onSuccess: refresh("getSetting") }),
  };
}

export type SequenceChanges = ReturnType<typeof useSequenceChanges>;
