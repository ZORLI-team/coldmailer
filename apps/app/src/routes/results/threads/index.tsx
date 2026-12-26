/**
 * `/results/threads` (AC-F043-3): the threads behind one number on the
 * results screen (a persona's replies, an angle's positive replies, a
 * step's sends, an agent's drafts), newest first, each opening in the inbox.
 * Threads of members' private mailboxes are counted but never listed; an
 * email not threaded yet is listed without a link.
 */
import { EmptyState, List, ListRow, Loading } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { formatDay } from "../../../lib/format.ts";
import { NextPageButton } from "../../../components/next-page-button.tsx";
import { useProspects } from "../../../lib/prospects.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { rsw } from "../components/messages.ts";
import { iw } from "../../inbox/components/messages.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { useResultsStyles } from "../../../styles/screens/results.ts";
import {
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

function Threads({ search }: { search: ThreadsSearch }) {
  const pages = useResultThreads(search, search);
  const names = useProspects(pages.items);
  if (pages.isPending) return <Loading shape="list" label={rsw("results.threads.loading")} />;
  if (pages.data === undefined) return <ApiProblem area="results" error={pages.error} />;
  if (pages.items.length === 0)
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
    <>
      <List role="region" aria-label={rsw("results.threads.list")}>
        {pages.items.map((thread) => {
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
      <NextPageButton pages={pages} area="results">
        {rsw("results.threads.more")}
      </NextPageButton>
    </>
  );
}

function ResultThreadsScreen() {
  useResultsStyles();
  const search = Route.useSearch();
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
      <Threads search={search} />
    </div>
  );
}
