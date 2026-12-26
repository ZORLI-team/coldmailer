/**
 * `/review` (F-041 screens: Review queue; T-052), from
 * design/screens/Review.dc.html: the researched contacts waiting for a
 * decision, best fit first, and the open one's first email with its
 * footnoted evidence, to approve and enrol (edited or not) or reject with a
 * reason. The address bar holds the open contact (`contact`); without one
 * the first is shown beside the list on wide screens.
 */
import { Button, EmptyState, Loading } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { AnglePane } from "./components/angle-pane.tsx";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { GroupOffers } from "./components/groups/group-offers.tsx";
import { GroupReading } from "./components/groups/group-reading.tsx";
import { rw } from "./components/messages.ts";
import { QueueList } from "./components/queue-list.tsx";
import type { OpenEmail } from "./components/open-email.ts";
import { useReviewStyles } from "../../styles/screens/review.ts";
import { useQueuePage } from "./queries.ts";
import { usePageTitle } from "../../lib/page-title.ts";

interface ReviewSearch {
  /** The group of first emails being read (CR-185). */
  group?: string;
  contact?: string;
  /** Which of the contact's emails is open, when two personas have one for them (CR-222). */
  run?: string;
}

export const Route = createFileRoute("/review/")({
  validateSearch: (search: Record<string, unknown>): ReviewSearch => ({
    ...(typeof search["group"] === "string" ? { group: search["group"] } : {}),
    ...(typeof search["contact"] === "string" ? { contact: search["contact"] } : {}),
    ...(typeof search["run"] === "string" ? { run: search["run"] } : {}),
  }),
  component: ReviewScreen,
});

function ReviewScreen() {
  useReviewStyles();
  usePageTitle(rw("review.title"));
  const { contact, group, run } = Route.useSearch();
  const open = contact === undefined ? undefined : { contactId: contact, runId: run };
  return group === undefined ? (
    <Queue open={open} />
  ) : (
    <GroupReading key={group} id={group} open={open} />
  );
}

function Queue({ open }: { open: OpenEmail | undefined }) {
  const first = useQueuePage(null);
  const shown = open ?? first.data?.items[0];
  let list;
  if (first.isPending) list = <Loading shape="list" label={rw("review.loading")} />;
  else if (first.isLoadingError) list = <ApiProblem area="review" error={first.error} />;
  else if (first.data.items.length === 0)
    list = (
      <EmptyState
        title={rw("review.emptyTitle")}
        text={rw("review.emptyText")}
        action={
          <div className="ce-review__empty-actions">
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.importCompanies}>{rw("empty.import")}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to={APP_ROUTES.personas}>{rw("empty.personas")}</Link>
            </Button>
          </div>
        }
      />
    );
  else
    list = (
      <QueueList items={first.data.items} nextCursor={first.data.nextCursor} current={shown} />
    );
  return (
    <div className="ce-review ce-app-panes" data-open={open === undefined ? "false" : "true"}>
      <section className="ce-review__list" aria-label={rw("review.list.label")}>
        <div className="ce-review__list-head ce-app-pane__head">
          <h1 className="ui-display">{rw("review.title")}</h1>
        </div>
        <p className="ce-review__why ui-small">{rw("review.text")}</p>
        <GroupOffers />
        {list}
        <p className="ce-review__note ui-small">{rw("review.note")}</p>
      </section>
      {shown === undefined ? null : (
        <AnglePane
          key={`${shown.contactId}:${shown.runId ?? ""}`}
          contactId={shown.contactId}
          runId={shown.runId}
        />
      )}
    </div>
  );
}
