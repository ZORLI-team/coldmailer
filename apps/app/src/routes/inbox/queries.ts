/**
 * The inbox's data (F-028, F-030): the thread list (or search results) a
 * page at a time, the filter counts, one thread with its triage label, its
 * newest reply draft, the mailboxes, saved views, and the changes: picking
 * a label, saving a view, and approving, undoing, editing, rewriting or
 * discarding a draft. Every change and every live update refreshes the
 * inbox's answers.
 */
import {
  type ApiError,
  useApiClient,
  useAssignThread as useAssignThreadCall,
  useCountThreads,
  useDiscardDraft,
  useEditDraft,
  useGetProspectDirectory,
  useGetThread,
  useGetThreadDraft,
  useListMailboxes,
  useListSavedViews,
  useListDraftVersions,
  useListWaitingSharedDrafts,
  usePickThreadIntent,
  useRemoveSavedView,
  useRewriteDraft,
  useSaveSavedView,
  type Schemas,
} from "@ce/client";
import { CAMPAIGNS_PAGE_SIZE, DRAFT_REFRESH_SECONDS } from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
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
import { useWorkspaceChosen } from "../../lib/workspace-chosen.ts";
import { pageFrom } from "../../lib/next-pages.ts";

/** The answers the inbox shows; each change or live update refreshes them. */
const INBOX_QUERIES: ReadonlySet<string> = new Set([
  "inboxThreads",
  "countThreads",
  "getThread",
  "getThreadDraft",
  "listWaitingSharedDrafts",
]);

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
  const enabled = useWorkspaceChosen();
  return useInfiniteQuery<
    Schemas.InboxThreadPage,
    ApiError,
    InfiniteData<Schemas.InboxThreadPage, string | undefined>,
    readonly ["inboxThreads", ViewFilters, boolean],
    string | undefined
  >({
    queryKey: ["inboxThreads", filters, assigned] as const,
    enabled,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      const query = {
        view: filters.view,
        filter: filters.filter,
        mailboxId: filters.mailboxId ?? undefined,
        assigned: assigned ? ("me" as const) : undefined,
        cursor: pageParam,
      };
      return filters.query === null
        ? client.call("listThreads", { query }, { signal })
        : client.call("searchThreads", { query: { q: filters.query, ...query } }, { signal });
    },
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

export function useMailboxes() {
  return useListMailboxes({}, { enabled: useWorkspaceChosen() });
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

/**
 * The names of the threads' contacts and companies, and the campaign holding
 * each company (CR-057): the rows carry only ids. At most CAMPAIGNS_PAGE_SIZE
 * of each are asked at once; rows past them show their address.
 */
export function useProspects(
  threads: readonly Pick<InboxThread, "contactId" | "companyId">[],
  enabled = true,
) {
  const ids = (pick: (thread: Pick<InboxThread, "contactId" | "companyId">) => string | null) =>
    [...new Set(threads.map(pick).filter((id): id is string => id !== null))]
      .sort()
      .slice(0, CAMPAIGNS_PAGE_SIZE)
      .join(",");
  const contactIds = ids((thread) => thread.contactId);
  const companyIds = ids((thread) => thread.companyId);
  return useGetProspectDirectory(
    { query: { contactIds, companyIds } },
    { enabled: useWorkspaceChosen() && enabled && (contactIds !== "" || companyIds !== "") },
  );
}

export type WaitingDraft = Schemas.WaitingDraft;

/**
 * The drafts that wait for approval in shared mailboxes, newest change first
 * (CR-145, audit finding R2): only for people who approve teammates' drafts.
 */
/** A draft's versions, newest first (CR-145); read only once `enabled` (its disclosure is open). */
export function useDraftVersions(draftId: string, cursor: string | null, enabled: boolean) {
  return useListDraftVersions(
    { path: { id: draftId }, query: pageFrom(cursor) },
    { enabled: useWorkspaceChosen() && enabled },
  );
}

export function useWaitingSharedDrafts(enabled: boolean) {
  const chosen = useWorkspaceChosen();
  return useListWaitingSharedDrafts({}, { enabled: chosen && enabled });
}
