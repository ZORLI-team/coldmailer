/**
 * The thread list (AC-F028-1): the mailboxes you may read as one list,
 * newest activity first, page after page, each row naming
 * who wrote (the contact's name and company once known, CR-057, else their
 * address), the subject, when, its label, and where the answer stands: with
 * an agent, waiting for a person or about to leave (CR-204). Threads waiting for a reply
 * read as unread. Loading, empty and problem states included; each empty
 * state offers its way on (CR-118): connect a first mailbox, or show every
 * label.
 */
import { Button, EmptyState, List, ListRow, Loading, StatusChip } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { Age } from "../../../components/time-zone/age.tsx";
import { useMailboxes } from "../../../lib/mailboxes.ts";
import {
  INBOX_CHANGED,
  useProspects,
  useThreadPages,
  type InboxSearch,
  type InboxThread,
  type ProspectDirectory,
  type ViewFilters,
} from "../queries.ts";
import { useRef } from "react";
import { BulkBar } from "../../../components/bulk/bulk-bar.tsx";
import { PickRow } from "../../../components/bulk/pick.tsx";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useCurrentInView } from "../../../lib/current-in-view.ts";
import { useInboxBulk } from "./inbox-bulk.ts";
import { iw } from "./messages.ts";
import { filterKey, intentKey, intentTone, isIntent, REPLY_TONE } from "./labels.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

function Chips({ thread }: { thread: InboxThread }) {
  const { intent, reply } = thread;
  return (
    <>
      {thread.triageStatus === "needs_review" ? (
        <StatusChip tone="caution">{iw("inbox.filter.needs_review")}</StatusChip>
      ) : null}
      {isIntent(intent) ? (
        <StatusChip tone={intentTone(intent)}>{iw(intentKey(intent))}</StatusChip>
      ) : null}
      {reply === null ? null : (
        <StatusChip tone={REPLY_TONE[reply]}>{iw(`inbox.reply.${reply}`)}</StatusChip>
      )}
    </>
  );
}

function emptyText(filters: ViewFilters, assigned: boolean): { title: string; text: string } {
  if (assigned && filters.query === null && filters.filter === "all")
    return { title: iw("inbox.empty.assignedTitle"), text: iw("inbox.empty.assignedText") };
  if (filters.query !== null)
    return {
      title: iw("inbox.empty.searchTitle", { query: filters.query }),
      text: iw("inbox.empty.searchText"),
    };
  if (filters.filter === "all")
    return { title: iw("inbox.empty.allTitle"), text: iw("inbox.empty.allText") };
  return {
    title: iw("inbox.empty.filterTitle", { filter: iw(filterKey(filters.filter)) }),
    text: iw("inbox.empty.filterText"),
  };
}

/** Who wrote: the contact's name and company when known, else the first address. */
function whoOf(thread: InboxThread, directory: ProspectDirectory | undefined): string {
  const contact = directory?.contacts.find((each) => each.id === thread.contactId);
  const company = directory?.companies.find(
    (each) => each.id === (thread.companyId ?? contact?.companyId),
  );
  const address = thread.participants[0] ?? iw("inbox.row.nobody");
  const name = contact?.name ?? null;
  const firm = company?.name ?? null;
  if (name !== null && firm !== null) return iw("inbox.row.named", { name, company: firm });
  return name ?? (firm === null ? address : iw("inbox.row.atCompany", { address, company: firm }));
}

export interface ThreadListProps {
  filters: ViewFilters;
  search: InboxSearch;
}

/** The way on from an empty list: connect a first mailbox, or show every label. */
function EmptyList({ filters, search }: ThreadListProps) {
  const mailboxes = useMailboxes();
  const noMailbox = mailboxes.data !== undefined && mailboxes.data.items.length === 0;
  const empty = emptyText(filters, search.assigned === "me");
  // A search has its own Clear search button beside the box.
  const searching = filters.query !== null;
  let action = null;
  if (!searching && noMailbox)
    action = (
      <Button asChild variant="primary">
        <Link to={APP_ROUTES.connectMailbox}>{iw("empty.connect")}</Link>
      </Button>
    );
  else if (!searching && filters.filter !== "all")
    action = (
      <Button asChild variant="secondary">
        <Link to={APP_ROUTES.inbox} search={{ ...search, filter: "all" }}>
          {iw("empty.showAll")}
        </Link>
      </Button>
    );
  if (!searching && noMailbox)
    return (
      <EmptyState
        title={iw("inbox.empty.allTitle")}
        text={iw("empty.noMailboxText")}
        action={action}
      />
    );
  return <EmptyState title={empty.title} text={empty.text} action={action} />;
}

export function ThreadList({ filters, search }: ThreadListProps) {
  const pages = useThreadPages(filters, search.assigned === "me");
  const prospects = useProspects(pages.items);
  const nameOf = (thread: InboxThread) => whoOf(thread, prospects.data);
  const bulk = useInboxBulk(pages.items);
  const list = useRef<HTMLDivElement>(null);
  useCurrentInView(list, search.thread);
  if (pages.isPending) return <Loading shape="list" label={iw("inbox.loading")} />;
  if (pages.data === undefined) return <ApiProblem area="inbox" error={pages.error} />;
  if (pages.items.length === 0) return <EmptyList filters={filters} search={search} />;
  return (
    <>
      <List ref={list}>
        {pages.items.map((thread) => (
          <PickRow key={thread.id} selection={bulk.selection} row={thread} name={nameOf(thread)}>
            <ListRow
              asChild
              title={nameOf(thread)}
              meta={<Age at={thread.lastActivityAt} />}
              sub={thread.subject === "" ? iw("inbox.row.noSubject") : thread.subject}
              chips={<Chips thread={thread} />}
              current={thread.id === search.thread}
              unread={thread.needsReply}
            >
              <Link to={APP_ROUTES.inbox} search={{ ...search, thread: thread.id }} />
            </ListRow>
          </PickRow>
        ))}
      </List>
      <NextPageButton pages={pages} area="inbox">
        {iw("inbox.list.older")}
      </NextPageButton>
      <BulkBar
        selection={bulk.selection}
        nameOf={nameOf}
        area="inbox"
        refresh={INBOX_CHANGED}
        actions={bulk.actions}
      />
    </>
  );
}
