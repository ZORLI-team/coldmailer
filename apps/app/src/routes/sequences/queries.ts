/**
 * The sequence screens' data (F-032): the workspace's sequences, one
 * sequence at a version, its enrolments, the mailboxes to send from, the
 * workspace's send window and compliance footer, and the changes, which refresh what they touch
 * once they land.
 */
import {
  useApiClient,
  useCreateSequence,
  useEnrolContact,
  useGetSequence,
  useGetSetting,
  useSaveSequenceVersion,
  useStopEnrollment,
  type Schemas,
} from "@ce/client";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";
import { useEverySequence } from "../../lib/every-page.ts";
import { useRefresher } from "../../lib/refresh.ts";
import { useSaveSetting } from "../../lib/settings.ts";

export type Sequence = Schemas.Sequence;
export type SequenceSummary = Schemas.SequenceSummary;
export type Enrolment = Schemas.Enrolment;
export type Mailbox = Schemas.Mailbox;

/** The workspace settings section of the send window (`apps/api/src/features/sequences/settings.ts`). */
export const SEND_WINDOW_SECTION = "send_window";

export function useSequences(archived = false) {
  return useEverySequence(archived);
}

export function useSequence(id: string, version: number | undefined, enabled = true) {
  const chosen = useWorkspaceChosen();
  return useGetSequence(
    { path: { id }, query: version === undefined ? {} : { version } },
    { enabled: chosen && enabled },
  );
}

export function useEnrolments(id: string) {
  const client = useApiClient();
  return useNextPages<Enrolment>(["listEnrollments", id], (cursor) =>
    client.call("listEnrollments", {
      path: { id },
      query: pageFrom(cursor),
    }),
  );
}

export function useSendWindow() {
  return useGetSetting(
    { path: { section: SEND_WINDOW_SECTION } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useSequenceChanges() {
  const refresh = useRefresher();
  return {
    create: useCreateSequence({ onSuccess: refresh("listSequences") }),
    save: useSaveSequenceVersion({ onSuccess: refresh("listSequences", "getSequence") }),
    enrol: useEnrolContact({ onSuccess: refresh("listEnrollments") }),
    stop: useStopEnrollment({ onSuccess: refresh("listEnrollments") }),
    saveWindow: useSaveSetting(),
    saveSetting: useSaveSetting(),
  };
}

export type SequenceChanges = ReturnType<typeof useSequenceChanges>;
