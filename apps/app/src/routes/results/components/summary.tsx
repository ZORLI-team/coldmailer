/**
 * Sent, replies, positive replies, unsubscribes and bounces for the period, each
 * Sent, replies, positive replies, meetings booked and unsubscribes for the period, each
 * opening its threads. Shares are of the people contacted in the period
 * (their first email went then), not of the emails sent (CR-139).
 */
import { rsw, type ResultsWord } from "./messages.ts";
import type { Period, RateMeasure, Results } from "../queries.ts";
import { countOf, shareOf } from "./format.ts";
import { ThreadLink } from "./thread-link.tsx";

const FIGURES: readonly { measure: RateMeasure; label: ResultsWord }[] = [
  { measure: "sent", label: "results.summary.sent" },
  { measure: "replied", label: "results.summary.replied" },
  { measure: "positive", label: "results.summary.positive" },
  { measure: "meetings", label: "results.summary.meetings" },
  { measure: "unsubscribed", label: "results.summary.unsubscribed" },
  { measure: "bounced", label: "results.summary.bounced" },
];

export function Summary({ results, period }: { results: Results; period: Period }) {
  const { totals } = results;
  const target = {
    dimension: "total" as const,
    key: "all",
    label: rsw("results.threads.everything"),
  };
  return (
    <dl className="ce-results__summary">
      {FIGURES.map(({ measure, label }) => (
        <div key={measure} className="ce-results__figure">
          <dt className="ui-small">{rsw(label)}</dt>
          <dd>
            <ThreadLink
              period={period}
              target={target}
              measure={measure}
              label={rsw("results.summary.open", {
                count: countOf(totals[measure]),
                what: rsw(label).toLowerCase(),
              })}
            >
              <span className="ui-title">{countOf(totals[measure])}</span>
            </ThreadLink>
            {measure === "sent" || totals.contacted === 0 ? null : (
              <span className="ce-results__muted ui-small">
                {" "}
                {rsw("results.ofContacted", {
                  share: shareOf(totals[measure], totals.contacted),
                  contacted: totals.contacted,
                })}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
