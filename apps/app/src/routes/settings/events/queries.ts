/**
 * Settings: event log's data (CR-145, audit finding R6; AC-F006-2,
 * AC-F005-4): the workspace's events, newest first, its dead letters, and
 * sending one again, which refreshes both lists once it lands.
 */
import { useListDeadLetters, useListEvents, useReplayDeadLetter, type Schemas } from "@ce/client";
import { useQueryClient } from "@tanstack/react-query";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";

export type EventRecord = Schemas.EventRecord;
export type DeadLetter = Schemas.DeadLetter;
export type DeadLetterStatus = "unresolved" | "replayed" | "all";

export interface EventSearch {
  readonly type?: string;
  readonly correlationId?: string;
  readonly before?: string;
}

/** Holding `events.read` (docs/permissions.md). */
export const EVENTS_READ = "events.read";
/** Holding `dead_letters.replay`. */
export const DEAD_LETTERS_REPLAY = "dead_letters.replay";

export function useEvents(search: EventSearch, enabled: boolean) {
  return useListEvents({ query: search }, { enabled: useWorkspaceChosen() && enabled });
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

export type Replay = ReturnType<typeof useReplay>;
