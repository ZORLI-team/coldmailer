/**
 * How a launched campaign is doing, on its own page (CR-150): sent, replies
 * and positive replies over the longest period results keep on one screen,
 * and the first emails for its persona that wait in Review, each a link to
 * where it is opened or acted on. Before, a running campaign showed only
 * how it was set up.
 */
import { RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { Loading } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { formatCount } from "../../../lib/format.ts";
import { countWords, useWorkWaiting } from "../../../lib/work-waiting.ts";
import { useResults } from "../../results/queries.ts";
import type { Campaign } from "../queries.ts";
import { lw } from "./messages.ts";

const MEASURES = ["sent", "replied", "positive"] as const;

export function CampaignProgress({ campaign }: { campaign: Campaign }) {
  const period = { campaign: campaign.id, days: RESULTS_PERIOD_DAYS_MAX };
  const results = useResults(period);
  const { firstEmails } = useWorkWaiting();
  if (results.isPending) return <Loading shape="row" label={lw("progress.loading")} />;
  if (results.isError) return <ApiProblem area="results" error={results.error} />;
  const { totals } = results.data;
  const reviews = (firstEmails?.items ?? []).filter(
    (item) => item.personaId === campaign.persona.id,
  ).length;
  return (
    <section className="ce-campaign-progress" aria-labelledby="campaign-progress">
      <div className="ce-campaign-progress__head">
        <h2 id="campaign-progress" className="ui-heading">
          {lw("progress.heading")}
        </h2>
        <Link className="ce-campaign-progress__link" to="/results" search={period}>
          {lw("progress.open")}
        </Link>
      </div>
      <dl className="ce-campaign-progress__figures">
        {MEASURES.map((measure) => (
          <div key={measure}>
            <dt className="ui-small">{lw(`progress.${measure}`)}</dt>
            <dd className="ui-title">{formatCount(totals[measure])}</dd>
          </div>
        ))}
        {firstEmails === null ? null : (
          <div>
            <dt className="ui-small">{lw("progress.review")}</dt>
            <dd className="ui-title">
              {countWords(reviews, firstEmails.more)}{" "}
              {reviews === 0 ? null : (
                <Link className="ce-campaign-progress__link" to="/review">
                  {lw("progress.reviewOpen")}
                </Link>
              )}
            </dd>
          </div>
        )}
      </dl>
      <p className="ui-small ce-campaign-progress__note">
        {lw("progress.period", { days: RESULTS_PERIOD_DAYS_MAX })}
      </p>
    </section>
  );
}
