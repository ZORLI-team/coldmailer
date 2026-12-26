/**
 * Settings: event log's data (CR-145, audit finding R6; AC-F006-2,
 * AC-F005-4): the workspace's events, newest first, its dead letters, and
 * sending one again, which refreshes both lists once it lands.
 */
import {
  useDismissDeadLetter,
  useGetEventArchive,
  useListDeadLetters,
  useListEventArchives,
  useListEvents,
  useReplayDeadLetter,
  type Schemas,
} from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type EventRecord = Schemas.EventRecord;
export type EventArchive = Schemas.EventArchive;
export type DeadLetter = Schemas.DeadLetter;
export type DeadLetterStatus = "unresolved" | "replayed" | "all";

export interface EventSearch {
  readonly type?: string;
  readonly correlationId?: string;
  readonly cursor?: string;
}

export function useEvents(search: EventSearch, enabled: boolean) {
  return useListEvents({ query: search }, { enabled: useWorkspaceChosen() && enabled });
}

export type ArchiveSearch = Pick<EventSearch, "correlationId" | "cursor">;

/** The files of events that left the live log (CR-231). */
export function useEventArchives(cursor: string | undefined) {
  return useListEventArchives({ query: { cursor } }, { enabled: useWorkspaceChosen() });
}

export function useArchivedEvents(id: string, search: ArchiveSearch) {
  return useGetEventArchive({ path: { id }, query: search }, { enabled: useWorkspaceChosen() });
}

export function useDeadLetters(status: DeadLetterStatus, enabled: boolean) {
  return useListDeadLetters({ query: { status } }, { enabled: useWorkspaceChosen() && enabled });
}

export function useReplay() {
  const queryClient = useQueryClient();
  return useReplayDeadLetter({
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["listDeadLetters"] }),
        queryClient.invalidateQueries({ queryKey: ["listEvents"] }),
      ]),
  });
}

export function useDismiss() {
  const queryClient = useQueryClient();
  return useDismissDeadLetter({
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listDeadLetters"] }),
  });
}

export type Replay = ReturnType<typeof useReplay>;
