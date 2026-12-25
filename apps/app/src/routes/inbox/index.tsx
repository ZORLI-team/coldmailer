/**
 * `/inbox` (F-028, F-030; design/screens/Main.dc.html): every mailbox you
 * may read as one list with views, filters and counts, search with
 * operators and saved views; the open thread with the agent's summary, the
 * messages and the reply draft to approve, edit or undo; and the context
 * pane. The address bar holds what is shown (`view`, `filter`, `mailbox`,
 * `q`) and the open `thread`, so every state can be linked. Changes arrive
 * live over the workspace's WebSocket.
 *
 * Three shapes (T-094, CR-114; boards Inbox, TabletInbox, MobileInbox and
 * MobileThread): on a desktop list, thread and context side by side; on a
 * tablet list and thread, the context in a sheet; on a phone the list and
 * the thread are separate screens, the thread with a way back and its reply
 * actions in a bar at the bottom. Below 1200 px the list's head is the
 * title, Search, Filters and one row of pills (`compact-filters.tsx`); on a
 * desktop the labels, mailboxes and saved views sit in the navigation under
 * Inbox (`nav-filters.tsx`, CR-135). Assigned to me (`assigned=me`, CR-139)
 * narrows the list to the shared threads you work on.
 */
import { EmptyState } from "@ce/ui";
import { useSaaSWorkspaces } from "@buildbase/sdk/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useViewport } from "../../components/layout/viewport.ts";
import { iw } from "./components/messages.ts";
import { AssignedToggle } from "./components/assignee.tsx";
import { CompactFilters } from "./components/compact-filters.tsx";
import { ScopeFilters } from "./components/list-filters.tsx";
import { NavFilters } from "./components/nav-filters.tsx";
import { SearchBox } from "./components/search-box.tsx";
import { WaitingApprovals } from "./components/waiting-approvals.tsx";
import { ThreadList } from "./components/thread-list.tsx";
import { ThreadPane } from "./components/thread-pane.tsx";
import { useCoalesced, useLiveUpdates } from "./components/use-live-updates.ts";
import { useInboxStyles } from "../../styles/screens/inbox.ts";
import {
  DEFAULT_FILTER,
  DEFAULT_VIEW,
  filtersOf,
  parseInboxSearch,
  type InboxSearch,
  type ViewFilters,
} from "./components/search-params.ts";
import { useInboxRefresh } from "./queries.ts";
import { usePageTitle } from "../../lib/page-title.ts";

export const Route = createFileRoute("/inbox/")({
  validateSearch: parseInboxSearch,
  component: InboxScreen,
});

/**
 * The address bar for a set of filters: defaults are left out; the open
 * thread and Assigned to me are kept.
 */
function searchFor(
  filters: ViewFilters,
  kept: Pick<InboxSearch, "thread" | "assigned">,
): InboxSearch {
  return {
    ...kept,
    view: filters.view === DEFAULT_VIEW ? undefined : filters.view,
    filter: filters.filter === DEFAULT_FILTER ? undefined : filters.filter,
    mailbox: filters.mailboxId ?? undefined,
    q: filters.query ?? undefined,
  };
}

function InboxScreen() {
  useInboxStyles();
  usePageTitle(iw("inbox.title"));
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/inbox/" });
  const filters = filtersOf(search);
  const refresh = useInboxRefresh();
  const workspace = useSaaSWorkspaces().currentWorkspace;
  const liveRefresh = useCoalesced(() => void refresh());
  useLiveUpdates(workspace?._id ?? null, liveRefresh, liveRefresh);

  const compact = useViewport() !== "desktop";

  const show = (next: ViewFilters) => {
    void navigate({
      search: searchFor(next, { thread: search.thread, assigned: search.assigned }),
    });
  };
  const onSearch = (query: string | null) => {
    // A search looks through every label; a pill narrows it after.
    show({ ...filters, query, filter: query === null ? filters.filter : "all" });
  };

  return (
    <div
      className="ce-inbox ce-app-panes"
      data-thread-open={search.thread === undefined ? "false" : "true"}
    >
      <section className="ce-inbox__list" aria-label={iw("inbox.list.label")}>
        <div className="ce-inbox__list-head ce-app-pane__head">
          {compact ? (
            <CompactFilters filters={filters} onSearch={onSearch} show={show} />
          ) : (
            <>
              {/* One line of title and whose mail; labels, mailboxes and saved views sit in the navigation (CR-135). */}
              <div className="ce-inbox__title-row">
                <h1 className="ui-title">{iw("inbox.title")}</h1>
                <ScopeFilters
                  filters={filters}
                  mailbox={false}
                  onChange={(change) => {
                    show({ ...filters, ...change });
                  }}
                />
              </div>
              <SearchBox key={filters.query ?? ""} query={filters.query} onSearch={onSearch} />
              <NavFilters filters={filters} show={show} />
            </>
          )}
          <div className="ce-inbox__queue">
            <AssignedToggle
              on={search.assigned === "me"}
              onChange={(on) => {
                void navigate({ search: { ...search, assigned: on ? "me" : undefined } });
              }}
            />
            <WaitingApprovals search={search} />
          </div>
        </div>
        <ThreadList filters={filters} search={search} />
      </section>
      {search.thread === undefined ? (
        <section
          className="ce-inbox__thread ce-inbox__thread--none"
          aria-label={iw("inbox.thread.noneLabel")}
        >
          <EmptyState title={iw("inbox.thread.noneTitle")} text={iw("inbox.thread.noneText")} />
        </section>
      ) : (
        <ThreadPane key={search.thread} search={search} threadId={search.thread} />
      )}
    </div>
  );
}
