/**
 * `/results` (F-043; design/screens/Results.dc.html): what the sends of one
 * campaign (or every one) got over the last 30, 90 or 365 days, measured by
 * replies, never opens: the totals, the days and the way from first email to
 * meeting as charts (CR-206), the reply rate by persona, what came of it by goal (CR-255), then by
 * angle, by why it was written then (CR-189), by subject line (CR-163), by step (which step got the reply), by mailbox, and the share of
 * drafts each agent wrote that people sent without edits. Every number
 * opens the threads it counts (AC-F043-3). The address bar holds the
 * campaign and the period, so a view can be linked.
 */
import { Button, EmptyState, Loading, Notice } from "@ce/ui";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { RESULTS_PERIOD_DAYS_DEFAULT, RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { CountedDayNote } from "../../components/time-zone/own-time.tsx";
import { PageHeader } from "../../components/layout/page-header.tsx";
import { Filters } from "./components/filters.tsx";
import { Funnel } from "./components/funnel.tsx";
import { ModelTable } from "./components/model-table.tsx";
import { byWeek } from "../../components/trend/day-columns.ts";
import { PersonaChart } from "./components/persona-chart.tsx";
import { ApiProblem } from "../../components/problem/api-problem.tsx";
import { RateTable } from "./components/rate-table.tsx";
import { useResultsStyles } from "../../styles/screens/results.ts";
import { Trend } from "./components/trend.tsx";
import { WinTable } from "./components/win-table.tsx";
import { Summary } from "./components/summary.tsx";
import { countOf, shareOf } from "./components/format.ts";
import { rsw } from "./components/messages.ts";
import { useCampaignChoices, useResults, type Period, type Results } from "./queries.ts";

export const Route = createFileRoute("/results/")({
  validateSearch: (search: Record<string, unknown>): Period => ({
    campaign: typeof search["campaign"] === "string" ? search["campaign"] : undefined,
    days: typeof search["days"] === "number" ? search["days"] : undefined,
  }),
  component: ResultsScreen,
});

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="ce-results__section">
      <h2 id={id} className="ui-heading">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Breakdown({ results, period }: { results: Results; period: Period }) {
  const stepName = (key: string) =>
    key === "1" ? rsw("results.step.first") : rsw("results.step.later", { position: key });
  return (
    <>
      <Summary results={results} period={period} />
      {results.totals.sent === 0 ? null : (
        <>
          <Section
            id="results-trend"
            title={rsw(byWeek(results.byDay) ? "results.trend.titleWeek" : "results.trend.title")}
          >
            <Trend days={results.byDay} />
            <CountedDayNote />
          </Section>
          <div className="ce-results__pair">
            <Section id="results-funnel" title={rsw("results.funnel.title")}>
              <div className="ce-results__panel">
                <Funnel totals={results.totals} period={period} />
              </div>
            </Section>
            {results.byPersona.length === 0 ? null : (
              <Section id="results-persona" title={rsw("results.persona.title")}>
                <div className="ce-results__panel">
                  <PersonaChart groups={results.byPersona} period={period} />
                </div>
              </Section>
            )}
          </div>
        </>
      )}
      {results.byWin.length === 0 ? null : (
        <Section id="results-wins" title={rsw("results.wins.title")}>
          <WinTable wins={results.byWin} />
          <p className="ce-results__muted ui-small">
            {rsw("results.wins.note", {
              share: shareOf(results.totals.wins, results.totals.contacted),
              contacted: results.totals.contacted,
            })}
          </p>
        </Section>
      )}
      {results.byAngle.length === 0 ? null : (
        <Section id="results-angle" title={rsw("results.angle.title")}>
          <RateTable
            caption={rsw("results.angle.caption")}
            nameHeader={rsw("results.column.angle")}
            dimension="angle"
            groups={results.byAngle}
            period={period}
          />
        </Section>
      )}
      {results.byWhyNow.length === 0 ? null : (
        <Section id="results-why-now" title={rsw("results.whyNow.title")}>
          <RateTable
            caption={rsw("results.whyNow.caption")}
            nameHeader={rsw("results.column.whyNow")}
            dimension="why_now"
            groups={results.byWhyNow}
            period={period}
          />
          <p className="ce-results__muted ui-small">{rsw("results.whyNow.note")}</p>
        </Section>
      )}
      {results.bySubject.length === 0 ? null : (
        <Section id="results-subject" title={rsw("results.subject.title")}>
          <RateTable
            caption={rsw("results.subject.caption")}
            nameHeader={rsw("results.column.subject")}
            dimension="subject"
            groups={results.bySubject}
            period={period}
            bounces
          />
          <p className="ce-results__muted ui-small">{rsw("results.subject.note")}</p>
        </Section>
      )}
      <div className="ce-results__pair">
        {results.byStep.length === 0 ? null : (
          <Section id="results-step" title={rsw("results.step.title")}>
            <RateTable
              caption={rsw("results.step.caption")}
              nameHeader={rsw("results.column.step")}
              dimension="step"
              groups={results.byStep}
              period={period}
              nameOf={(group) => stepName(group.key)}
              kind="steps"
            />
          </Section>
        )}
        {results.byMailbox.length === 0 ? null : (
          <Section id="results-mailbox" title={rsw("results.mailbox.title")}>
            <RateTable
              caption={rsw("results.mailbox.caption")}
              nameHeader={rsw("results.column.mailbox")}
              dimension="mailbox"
              groups={results.byMailbox}
              period={period}
              bounces
            />
          </Section>
        )}
      </div>
      {results.byModel.length === 0 ? null : (
        <Section id="results-model" title={rsw("results.writer.title")}>
          <ModelTable groups={results.byModel} period={period} />
          <p className="ce-results__muted ui-small">{rsw("results.writer.note")}</p>
        </Section>
      )}
    </>
  );
}

function ResultsScreen() {
  useResultsStyles();
  const period = Route.useSearch();
  const navigate = useNavigate({ from: "/results/" });
  const results = useResults(period);
  const campaigns = useCampaignChoices();
  // Something may have been sent outside what is shown, so nothing here is not "nothing yet" (CR-226).
  const filtered =
    (period.campaign !== undefined ||
      (period.days ?? RESULTS_PERIOD_DAYS_DEFAULT) < RESULTS_PERIOD_DAYS_MAX) &&
    campaigns.data?.items.some((each) => each.status !== "draft") === true;
  let body;
  if (results.isPending) body = <Loading shape="list" label={rsw("results.loading")} />;
  else if (results.isLoadingError) body = <ApiProblem area="results" error={results.error} />;
  else if (results.data.totals.sent === 0 && results.data.byModel.length === 0)
    body = (
      <EmptyState
        title={rsw(filtered ? "results.emptyFilteredTitle" : "results.emptyTitle")}
        text={rsw(filtered ? "results.emptyFilteredText" : "results.emptyText")}
        action={
          filtered ? (
            <Button
              onClick={() => {
                void navigate({ search: { days: RESULTS_PERIOD_DAYS_MAX } });
              }}
            >
              {rsw("results.showAll")}
            </Button>
          ) : (
            <Button asChild variant="secondary">
              <Link to={APP_ROUTES.campaigns}>{rsw("empty.campaigns")}</Link>
            </Button>
          )
        }
      />
    );
  else body = <Breakdown results={results.data} period={period} />;
  return (
    <div className="ce-app-page ce-results">
      <PageHeader
        title={rsw("results.title")}
        text={rsw("results.text")}
        actions={
          <Filters
            period={period}
            onChange={(next) => {
              void navigate({ search: next });
            }}
          />
        }
      />
      {(results.data?.busyDomains ?? []).map((busy) => (
        <Notice
          key={busy.domain}
          tone="caution"
          title={rsw("results.busy.title", { domain: busy.domain })}
        >
          {rsw("results.busy.text", { sent: countOf(busy.sent), limit: countOf(busy.limit) })}
        </Notice>
      ))}
      {results.data?.partial === true ? (
        <Notice tone="neutral" title={rsw("results.partial.title")}>
          {rsw("results.partial.text")}
        </Notice>
      ) : null}
      {body}
    </div>
  );
}
