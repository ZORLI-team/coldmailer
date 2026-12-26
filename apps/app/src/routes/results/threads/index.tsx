/**
 * `/results/threads` (AC-F043-3): the threads behind one number on the
 * results screen (a persona's replies, an angle's positive replies, a
 * step's sends, an agent's drafts), newest first, each opening in the inbox.
 * Threads of members' private mailboxes are counted but never listed; an
 * email not threaded yet is listed without a link.
 */
import { Button, EmptyState, List, ListRow, Loading } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { formatDay } from "../../../lib/format.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { rsw } from "../components/messages.ts";
import { iw } from "../../inbox/components/messages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useResultsStyles } from "../../../styles/screens/results.ts";
import {
  useNames,
  useResultThreads,
  type Dimension,
  type Measure,
  type Period,
  type ResultThread,
} from "../queries.ts";

interface ThreadsSearch extends Period {
  dimension: Dimension;
  key: string;
  measure: Measure;
  label: string;
}

const DIMENSIONS: readonly Dimension[] = [
  "total",
  "persona",
  "angle",
  "why_now",
  "subject",
  "step",
  "mailbox",
  "model",
];
const MEASURES: readonly Measure[] = [
  "sent",
  "replied",
  "positive",
  "unsubscribed",
  "bounced",
  "meetings",
  "drafts",
  "unedited",
];

export const Route = createFileRoute("/results/threads/")({
  validateSearch: (search: Record<string, unknown>): ThreadsSearch => {
    const text = (name: string) => (typeof search[name] === "string" ? search[name] : "");
    const dimension = DIMENSIONS.find((each) => each === search["dimension"]) ?? "total";
    return {
      dimension,
      key: text("key") === "" ? "all" : text("key"),
      measure: MEASURES.find((each) => each === search["measure"]) ?? "sent",
      label: text("label"),
      campaign: text("campaign") === "" ? undefined : text("campaign"),
      days: typeof search["days"] === "number" ? search["days"] : undefined,
    };
  },
  component: ResultThreadsScreen,
});

/** Where each page shown starts; the first starts at null. */
type Cursors = readonly (string | null)[];

function Page({ search, cursor }: { search: ThreadsSearch; cursor: string | null }) {
  const page = useResultThreads(search, search, cursor);
  const names = useNames(page.data?.items);
  if (page.isPending) return <Loading shape="list" label={rsw("results.threads.loading")} />;
  if (page.isLoadingError) return <ApiProblem area="results" error={page.error} />;
  if (page.data.items.length === 0 && cursor === null)
    return (
      <EmptyState
        title={rsw("results.threads.emptyTitle")}
        text={rsw("results.threads.emptyText")}
      />
    );
  const contact = (thread: ResultThread) =>
    names.data?.contacts.find((each) => each.id === thread.contactId);
  const company = (thread: ResultThread) =>
    names.data?.companies.find((each) => each.id === thread.companyId);
  return (
    <List role="region" aria-label={rsw("results.threads.list")}>
      {page.data.items.map((thread) => {
        const who = contact(thread)?.name ?? rsw("results.threads.someone");
        const where = company(thread)?.name ?? company(thread)?.domain ?? "";
        const when = formatDay(thread.at);
        const intent =
          thread.intent === null
            ? ""
            : iw(`inbox.intent.${thread.intent}` as "inbox.intent.interested");
        const sub = [where, intent].filter((part) => part !== "").join(" · ");
        return (
          <ListRow
            key={thread.enrollmentId ?? thread.threadId ?? String(thread.at)}
            asChild
            title={who}
            meta={when}
            sub={sub === "" ? undefined : sub}
          >
            {thread.readable && thread.threadId !== null ? (
              <Link to={APP_ROUTES.inbox} search={{ thread: thread.threadId }} />
            ) : (
              <div />
            )}
          </ListRow>
        );
      })}
    </List>
  );
}

function ResultThreadsScreen() {
  useResultsStyles();
  const search = Route.useSearch();
  const [pages, setPages] = useState<Cursors>([null]);
  const period: Period = { campaign: search.campaign, days: search.days };
  return (
    <div className="ce-app-page ce-results">
      <PageHeader
        back={
          <Link to={APP_ROUTES.results} search={period}>
            {rsw("results.threads.back")}
          </Link>
        }
        title={rsw(`results.threads.title.${search.measure}`)}
        text={search.label === "" ? rsw("results.threads.everything") : search.label}
      />
      {pages.map((cursor) => (
        <Page key={cursor} search={search} cursor={cursor} />
      ))}
      <MorePages search={search} pages={pages} onMore={setPages} />
    </div>
  );
}

function MorePages({
  search,
  pages,
  onMore,
}: {
  search: ThreadsSearch;
  pages: Cursors;
  onMore: (pages: Cursors) => void;
}) {
  const last = useResultThreads(search, search, pages.at(-1) ?? null);
  const next = last.data?.nextCursor ?? null;
  if (next === null) return null;
  return (
    <Button
      variant="secondary"
      onClick={() => {
        onMore([...pages, next]);
      }}
    >
      {rsw("results.threads.more")}
    </Button>
  );
}
