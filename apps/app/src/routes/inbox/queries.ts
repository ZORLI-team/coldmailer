/**
 * The inbox's data (F-028, F-030): the thread list (or search results) a
 * page at a time, the filter counts, one thread with its triage label, its
 * newest reply draft, the mailboxes, saved views, and the changes: picking
 * a label, saving a view, and approving, undoing, editing, rewriting or
 * discarding a draft. Every change and every live update refreshes the
 * inbox's answers.
 */
import {
  useApiClient,
  useAssignThread as useAssignThreadCall,
  useCountThreads,
  useDiscardDraft,
  useEditDraft,
  useGetThread,
  useGetThreadDraft,
  useListSavedViews,
  usePickThreadIntent,
  useRemoveSavedView,
  useRewriteDraft,
  useSaveSavedView,
  type Schemas,
} from "@ce/client";
import { DRAFT_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useQueryClient } from "@tanstack/react-query";
import type { ViewFilters } from "./components/search-params.ts";
import { useCallback } from "react";

export type InboxThread = Schemas.InboxThread;
export type ThreadView = Schemas.InboxThreadView;
export type InboxMessage = Schemas.InboxMessage;
export type Triage = NonNullable<Schemas.InboxTriage>;
export type Draft = NonNullable<Schemas.Draft>;
export type Mailbox = Schemas.Mailbox;
export type ProspectDirectory = Schemas.ProspectDirectory;
export type {
  InboxFilter,
  InboxSearch,
  InboxView,
  SavedView,
  ViewFilters,
} from "./components/search-params.ts";
export {
  DEFAULT_FILTER,
  DEFAULT_VIEW,
  filtersOf,
  parseInboxSearch,
  savedFilters,
} from "./components/search-params.ts";
export { useProspects } from "../../lib/prospects.ts";
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { pageFrom, useNextPages } from "../../lib/next-pages.ts";

/** The answers the inbox shows; each change or live update refreshes them. */
export const INBOX_CHANGED: readonly string[] = [
  "inboxThreads",
  "countThreads",
  "getThread",
  "getThreadDraft",
  "listWaitingSharedDrafts",
];
const INBOX_QUERIES: ReadonlySet<string> = new Set(INBOX_CHANGED);

export function useInboxRefresh(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(
    () =>
      queryClient.invalidateQueries({
        predicate: (query) => INBOX_QUERIES.has(String(query.queryKey[0])),
      }),
    [queryClient],
  );
}

/**
 * The thread list, newest activity first, INBOX_PAGE_SIZE at a time; search
 * when there are words; only the threads assigned to you when `assigned`.
 */
export function useThreadPages(filters: ViewFilters, assigned = false) {
  const client = useApiClient();
  return useNextPages<InboxThread>(["inboxThreads", filters, assigned], (cursor) => {
    const query = {
      view: filters.view,
      filter: filters.filter,
      mailboxId: filters.mailboxId ?? undefined,
      assigned: assigned ? ("me" as const) : undefined,
      ...pageFrom(cursor),
    };
    return filters.query === null
      ? client.call("listThreads", { query })
      : client.call("searchThreads", { query: { q: filters.query, ...query } });
  });
}

export function useThreadCounts(filters: ViewFilters) {
  return useCountThreads(
    { query: { view: filters.view, mailboxId: filters.mailboxId ?? undefined } },
    { enabled: useWorkspaceChosen() },
  );
}

export function useThread(id: string | undefined) {
  return useGetThread({ path: { id: id ?? "" } }, { enabled: useWorkspaceChosen() && !!id });
}

/** States in which a draft changes on its own: read it again every DRAFT_REFRESH_SECONDS. */
const MOVING: ReadonlySet<Draft["status"]> = new Set(["drafting", "approved", "sending"]);

export function useThreadDraft(threadId: string | undefined) {
  return useGetThreadDraft(
    { query: { threadId: threadId ?? "" } },
    {
      enabled: useWorkspaceChosen() && !!threadId,
      refetchInterval: (query) => {
        const draft = query.state.data?.draft ?? null;
        return draft !== null && (MOVING.has(draft.status) || draft.rewriting !== null)
          ? DRAFT_REFRESH_SECONDS * MS_PER_SECOND
          : false;
      },
    },
  );
}

export function useSavedViews() {
  return useListSavedViews({}, { enabled: useWorkspaceChosen() });
}

export function useSavedViewChanges() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ["listSavedViews"] });
  return {
    save: useSaveSavedView({ onSuccess }),
    remove: useRemoveSavedView({ onSuccess }),
  };
}

export function useAssignThread() {
  return useAssignThreadCall({ onSuccess: useInboxRefresh() });
}

export function useIntentPick() {
  return usePickThreadIntent({ onSuccess: useInboxRefresh() });
}

/** The draft's changes besides approval (use-draft-actions.ts); each refreshes the inbox. */
export function useDraftChanges() {
  const onSuccess = useInboxRefresh();
  return {
    edit: useEditDraft({ onSuccess }),
    rewrite: useRewriteDraft({ onSuccess }),
    discard: useDiscardDraft({ onSuccess }),
  };
}

export type DraftChanges = ReturnType<typeof useDraftChanges>;

export type WaitingDraft = Schemas.WaitingDraft;

/** A draft's versions, newest first (CR-145); read only once `enabled` (its disclosure is open). */
export function useDraftVersions(draftId: string, enabled: boolean) {
  const client = useApiClient();
  return useNextPages<Schemas.DraftVersion>(
    ["listDraftVersions", draftId],
    (cursor) =>
      client.call("listDraftVersions", { path: { id: draftId }, query: pageFrom(cursor) }),
    { enabled },
  );
}

/**
 * The drafts that wait for approval in shared mailboxes, newest change first
 * (CR-145, audit finding R2): only for people who approve teammates' drafts.
 */
export function useWaitingSharedDrafts(enabled: boolean) {
  const client = useApiClient();
  return useNextPages<WaitingDraft>(
    ["listWaitingSharedDrafts"],
    (cursor) => client.call("listWaitingSharedDrafts", { query: pageFrom(cursor) }),
    { enabled },
  );
}
