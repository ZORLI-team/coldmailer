/**
 * Home's "Now" row (CR-150): the numbers a person opens the app for, each a
 * link to where they act on it: threads to answer, first emails to review,
 * what went out today of what the mailboxes may send, and what the last days
 * brought. Shown once a campaign has launched or something waits; before
 * that the next step has the page. A number the role may not read is left
 * out.
 */
import { useGetMailboxHealth, useGetResults, type Schemas } from "@ce/client";
import { RESULTS_PERIOD_DAYS_DEFAULT } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { Loading } from "@ce/ui";
import { ColumnChart } from "@ce/ui/views";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CountedDayNote } from "../../../components/time-zone/own-time.tsx";
import { dayColumns } from "../../../components/trend/day-columns.ts";
import { formatCount } from "../../../lib/format.ts";
import { countWords, useWorkWaiting } from "../../../lib/work-waiting.ts";
import { useWorkspaceChosen } from "../../../lib/workspace-chosen.ts";
import { ht } from "./messages.ts";

type Health = Schemas.MailboxHealthList["items"][number];

/** Whether a mailbox can send now: signed in, not paused, its domain passing. */
function sendsNow({ status, sending }: Health): boolean {
  return (
    (status === "connected" || status === "degraded") &&
    !sending.paused &&
    sending.domain === "passing"
  );
}

function Tile({ value, label, children }: { value: string; label: string; children: ReactNode }) {
  return (
    <li className="ce-home-now__tile">
      <span className="ui-title">{value}</span> <span className="ui-label">{label}</span>
      {children}
    </li>
  );
}

function sentTile(items: readonly Health[]) {
  const sent = items.reduce((sum, mailbox) => sum + mailbox.sending.slotsToday, 0);
  const able = items.filter(sendsNow);
  const room = able.reduce((sum, mailbox) => sum + mailbox.sending.dailyCap, 0);
  return {
    value: formatCount(sent),
    text: able.length === 0 ? ht("now.sent.none") : ht("now.sent.room", { room }),
  };
}

export function Today({ launched }: { launched: boolean }) {
  const enabled = useWorkspaceChosen();
  const waiting = useWorkWaiting();
  const health = useGetMailboxHealth({}, { enabled: enabled && launched });
  const results = useGetResults({ query: {} }, { enabled: enabled && launched });
  const { replies, firstEmails } = waiting;
  if (waiting.pending || (launched && (health.isPending || results.isPending)))
    return launched ? <Loading shape="row" label={ht("now.loading")} /> : null;
  const reviews = firstEmails?.items.length ?? 0;
  if (!launched && (replies ?? 0) === 0 && reviews === 0) return null;
  const sent = health.data === undefined ? null : sentTile(health.data.items);
  const totals = results.data?.totals;
  return (
    <section className="ce-home-panel" aria-labelledby="home-now">
      <h2 id="home-now" className="ui-heading ce-home-now__title">
        {ht("now.heading")}
      </h2>
      <ul className="ce-home-now">
        {replies === null ? null : (
          <Tile value={formatCount(replies)} label={ht("now.replies", { count: replies })}>
            <Link className="ce-home-now__link" to={APP_ROUTES.inbox}>
              {ht(replies === 0 ? "now.replies.none" : "now.replies.open")}
            </Link>
          </Tile>
        )}
        {firstEmails === null ? null : (
          <Tile
            value={countWords(reviews, firstEmails.more)}
            label={ht("now.reviews", { count: reviews })}
          >
            <Link className="ce-home-now__link" to={APP_ROUTES.review}>
              {ht(reviews === 0 ? "now.reviews.none" : "now.reviews.open")}
            </Link>
          </Tile>
        )}
        {sent === null ? null : (
          <Tile value={sent.value} label={ht("now.sent")}>
            <Link className="ce-home-now__link" to={APP_ROUTES.mailboxes}>
              {sent.text}
            </Link>
          </Tile>
        )}
        {totals === undefined ? null : (
          <Tile
            value={formatCount(totals.replied)}
            label={ht("now.results", { days: RESULTS_PERIOD_DAYS_DEFAULT })}
          >
            <Link className="ce-home-now__link" to={APP_ROUTES.results}>
              {ht("now.results.open", { sent: formatCount(totals.sent) })}
            </Link>
          </Tile>
        )}
      </ul>
      {totals === undefined || totals.sent === 0 ? null : (
        <ColumnChart
          className="ce-home-now__trend"
          label={ht("now.trend")}
          columnsLabel={ht("now.trend.day")}
          series={[
            {
              name: ht("now.trend.series", { days: RESULTS_PERIOD_DAYS_DEFAULT }),
              tone: "strong",
            },
          ]}
          columns={dayColumns(results.data?.byDay ?? [], (day) => [day.sent])}
          format={formatCount}
        />
      )}
      {sent === null && totals === undefined ? null : <CountedDayNote />}
    </section>
  );
}
