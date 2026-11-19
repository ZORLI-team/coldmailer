/**
 * `/results/threads` (AC-F043-3): the threads behind one number on the
 * results screen (a persona's replies, an angle's positive replies, a
 * step's sends, a model's drafts), newest first, each opening in the inbox.
 * Threads of members' private mailboxes are counted but never listed; an
 * email not threaded yet is listed without a link.
 */
import { Button, EmptyState, List, ListRow, Skeleton } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { t } from "../../../messages/index.ts";
import { Problem } from "../components/problem.tsx";
import "../components/results.css";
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

const DIMENSIONS: readonly Dimension[] = ["total", "persona", "angle", "step", "mailbox", "model"];
const MEASURES: readonly Measure[] = [
  "sent",
  "replied",
  "positive",
  "unsubscribed",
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

function Page({ search, offset }: { search: ThreadsSearch; offset: number }) {
  const page = useResultThreads(search, search, offset);
  const names = useNames(page.data?.items);
  if (page.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={t("results.threads.loading")} />;
  if (page.isError) return <Problem error={page.error} />;
  if (page.data.items.length === 0 && offset === 0)
    return (
      <EmptyState title={t("results.threads.emptyTitle")} text={t("results.threads.emptyText")} />
    );
  const contact = (thread: ResultThread) =>
    names.data?.contacts.find((each) => each.id === thread.contactId);
  const company = (thread: ResultThread) =>
    names.data?.companies.find((each) => each.id === thread.companyId);
  return (
    <List role="region" aria-label={t("results.threads.list")}>
      {page.data.items.map((thread) => {
        const who = contact(thread)?.name ?? t("results.threads.someone");
        const where = company(thread)?.name ?? company(thread)?.domain ?? "";
        const when = new Date(thread.at).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        });
        const intent =
          thread.intent === null
            ? ""
            : t(`inbox.intent.${thread.intent}` as "inbox.intent.interested");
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
              <Link to="/inbox" search={{ thread: thread.threadId }} />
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
  const search = Route.useSearch();
  const [pages, setPages] = useState<number[]>([0]);
  const period: Period = { campaign: search.campaign, days: search.days };
  return (
    <div className="ce-app-page ce-results">
      <div className="ce-results__heading">
        <p className="ui-small">
          <Link to="/results" search={period}>
            {t("results.threads.back")}
          </Link>
        </p>
        <h1 className="ui-display">{t(`results.threads.title.${search.measure}`)}</h1>
        <p className="ce-results__muted ui-small">
          {search.label === "" ? t("results.threads.everything") : search.label}
        </p>
      </div>
      {pages.map((offset) => (
        <Page key={offset} search={search} offset={offset} />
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
  pages: number[];
  onMore: (pages: number[]) => void;
}) {
  const last = useResultThreads(search, search, pages.at(-1) ?? 0);
  const next = last.data?.next ?? null;
  if (next === null) return null;
  return (
    <Button
      variant="secondary"
      onClick={() => {
        onMore([...pages, next]);
      }}
    >
      {t("results.threads.more")}
    </Button>
  );
}
