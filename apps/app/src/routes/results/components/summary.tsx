/** Sent, replies, positive replies and unsubscribes for the period, each opening its threads. */
import { t, type MessageKey } from "../../../messages/index.ts";
import type { Period, RateMeasure, Results } from "../queries.ts";
import { countOf, shareOf } from "./format.ts";
import { ThreadLink } from "./thread-link.tsx";

const FIGURES: readonly { measure: RateMeasure; label: MessageKey }[] = [
  { measure: "sent", label: "results.summary.sent" },
  { measure: "replied", label: "results.summary.replied" },
  { measure: "positive", label: "results.summary.positive" },
  { measure: "unsubscribed", label: "results.summary.unsubscribed" },
];

export function Summary({ results, period }: { results: Results; period: Period }) {
  const { totals } = results;
  const target = {
    dimension: "total" as const,
    key: "all",
    label: t("results.threads.everything"),
  };
  return (
    <dl className="ce-results__summary">
      {FIGURES.map(({ measure, label }) => (
        <div key={measure} className="ce-results__figure">
          <dt className="ui-small">{t(label)}</dt>
          <dd>
            <ThreadLink
              period={period}
              target={target}
              measure={measure}
              label={t("results.summary.open", {
                count: countOf(totals[measure]),
                what: t(label).toLowerCase(),
              })}
            >
              <span className="ui-title">{countOf(totals[measure])}</span>
            </ThreadLink>
            {measure === "sent" ? null : (
              <span className="ce-results__muted ui-small">
                {" "}
                {t("results.ofSent", { share: shareOf(totals[measure], totals.sent) })}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
