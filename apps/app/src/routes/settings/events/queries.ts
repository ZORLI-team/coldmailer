/**
 * Settings: event log's data (CR-145, audit finding R6; AC-F006-2,
 * AC-F005-4): the workspace's events, newest first, its dead letters, and
 * sending one again, which refreshes both lists once it lands.
 */
import { useApiClient, useDismissDeadLetter, useReplayDeadLetter, type Schemas } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { pageFrom, useNextPages } from "../../../lib/next-pages.ts";

export type EventRecord = Schemas.EventRecord;
export type EventArchive = Schemas.EventArchive;
export type DeadLetter = Schemas.DeadLetter;
export type DeadLetterStatus = "unresolved" | "replayed" | "all";

export interface EventSearch {
  readonly type?: string;
  readonly correlationId?: string;
}

export function useEvents(search: EventSearch) {
  const client = useApiClient();
  return useNextPages<EventRecord>(["listEvents", search], (cursor) =>
    client.call("listEvents", { query: { ...search, ...pageFrom(cursor) } }),
  );
}

/** The files of events that left the live log (CR-231). */
export function useEventArchives() {
  const client = useApiClient();
  return useNextPages<EventArchive>(["listEventArchives"], (cursor) =>
    client.call("listEventArchives", { query: pageFrom(cursor) }),
  );
}

export type ArchiveSearch = Pick<EventSearch, "correlationId">;

export function useArchivedEvents(id: string, search: ArchiveSearch) {
  const client = useApiClient();
  return useNextPages<EventRecord>(["getEventArchive", id, search], (cursor) =>
    client.call("getEventArchive", { path: { id }, query: { ...search, ...pageFrom(cursor) } }),
  );
}

export function useDeadLetters(status: DeadLetterStatus) {
  const client = useApiClient();
  return useNextPages<DeadLetter>(["listDeadLetters", status], (cursor) =>
    client.call("listDeadLetters", { query: { status, ...pageFrom(cursor) } }),
  );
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
