/**
 * Researching the rest of a persona's companies (CR-121): how many still
 * wait for research with its current version, a button that researches
 * them (up to the request cap, or until none waits, a few runs at a time), and the latest
 * request: progress while it runs, then how it ended, with the companies
 * it skipped and why, and the way to Review. The persona screen shows it
 * under calibration; the campaign wizard's companies step too.
 */
import { RESEARCH_BATCH_CONCURRENCY } from "@ce/core/constants";
import { APP_ROUTES } from "@ce/core/app-routes";
import { Button, Loading, Notice, toast, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import {
  usePersonaResearch,
  useResearchChanges,
  type PersonaResearch,
  type ResearchBatch,
} from "../../queries.ts";
import { OFFERS_UPDATE } from "@ce/core/permissions";
import { useHolds } from "../../../../lib/access.ts";
import { rw, type ReviewWord } from "../messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ResearchItems } from "./research-items.tsx";
import "../../../../styles/screens/research.css";

const SKIP_REASONS = [
  "do_not_contact",
  "running",
  "researched",
  "archived",
  "not_found",
  "no_credits",
  "stopped_by_person",
  "workspace_archived",
  "persona_gone",
  "switched_off",
] as const;

function waitingText(research: PersonaResearch): string {
  const version = research.personaVersion;
  if (research.waitingMore)
    return rw("research.waitingMore", { count: research.perRequest, version });
  if (research.waiting === 0) return rw("research.none", { version });
  if (research.waiting === 1) return rw("research.waitingOne", { version });
  return rw("research.waiting", { count: research.waiting, version });
}

function startLabel(count: number): string {
  return count === 1 ? rw("research.startOne") : rw("research.start", { count });
}

function Skipped({ batch }: { batch: ResearchBatch }) {
  const skipped = batch.items.filter((item) => item.outcome === "skipped");
  if (skipped.length === 0) return null;
  const counts = new Map<string, number>();
  for (const item of skipped) {
    const reason = (SKIP_REASONS as readonly string[]).includes(item.reason ?? "")
      ? (item.reason ?? "other")
      : "other";
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return (
    <div className="ce-research__skipped">
      <p className="ui-small">{rw("research.skipped")}</p>
      <ul className="ce-research__reasons ui-small">
        {[...counts].map(([reason, count]) => (
          <li key={reason}>{rw(`research.reason.${reason}` as ReviewWord, { count })}</li>
        ))}
      </ul>
    </div>
  );
}

function Progress({ batch }: { batch: ResearchBatch }) {
  const { counts } = batch;
  const total = counts.queued + counts.running + counts.researched + counts.failed + counts.waiting;
  const withAgents =
    counts.waiting > 0 ? ` ${rw("research.withAgents", { count: counts.waiting })}` : null;
  if (batch.status === "running")
    return (
      <p className="ui-body" role="status">
        {rw("research.running", {
          done: counts.researched + counts.failed,
          total,
          running: counts.running,
          queued: counts.queued,
        })}
        {withAgents}
        {batch.untilDone
          ? ` ${rw("research.goesOn", { count: batch.startedBefore + batch.skippedBefore })}`
          : null}
      </p>
    );
  // The batch hands its last companies over and ends; they are not researched yet.
  if (batch.status === "finished" && counts.waiting > 0)
    return (
      <p className="ui-body" role="status">
        {rw("research.handedOver", { done: counts.researched + counts.failed, total })}
        {withAgents}
      </p>
    );
  if (batch.status === "finished")
    return (
      <p className="ui-body" role="status">
        {rw("research.finished", { researched: counts.researched, failed: counts.failed })}
        {counts.replaced > 0 ? ` ${rw("research.replaced", { count: counts.replaced })}` : null}
      </p>
    );
  const notResearched = batch.items.filter(
    (item) => item.outcome === "skipped" && item.reason === batch.stopReason,
  ).length;
  return (
    <Notice
      tone="caution"
      role="status"
      title={rw(`research.stopped.${batch.stopReason ?? "stopped_by_person"}` as ReviewWord)}
    >
      {rw("research.stoppedText", { count: notResearched })}
    </Notice>
  );
}

export function ResearchBody({ personaId }: { personaId: string }) {
  const research = usePersonaResearch(personaId);
  const changes = useResearchChanges();
  const mayStart = useHolds(OFFERS_UPDATE) !== false;
  if (research.isPending) return <Loading shape="row" label={rw("research.loading")} />;
  if (research.isLoadingError) return <ApiProblem area="review" error={research.error} />;
  const { batch } = research.data;
  const running = batch?.status === "running";
  const count = research.data.waitingMore ? research.data.perRequest : research.data.waiting;
  const start = (untilDone: boolean) => {
    changes.start.mutate(
      { path: { id: personaId }, body: untilDone ? { untilDone } : {} },
      {
        onSuccess: (answer) => {
          const queued = answer.batch?.counts.queued ?? count;
          toast(
            queued === 1 ? rw("research.startedOne") : rw("research.started", { count: queued }),
          );
        },
      },
    );
  };
  return (
    <div className="ce-research">
      {batch === null ? null : (
        <>
          <Progress batch={batch} />
          <Skipped batch={batch} />
          <p className="ui-small ce-research__muted">
            {rw("research.reviewText")}{" "}
            <TextLink asChild>
              <Link to={APP_ROUTES.review}>{rw("research.review")}</Link>
            </TextLink>
          </p>
          <ResearchItems batch={batch} />
        </>
      )}
      {running ? null : <p className="ui-body">{waitingText(research.data)}</p>}
      {!mayStart || (!running && count === 0) ? null : (
        <div className="ce-research__actions">
          {running ? (
            <Button
              busy={changes.stop.isPending}
              disabled={changes.stop.isPending}
              onClick={() => {
                changes.stop.mutate({ path: { id: personaId } });
              }}
            >
              {rw("research.stop")}
            </Button>
          ) : (
            <>
              <Button
                busy={changes.start.isPending}
                variant="primary"
                disabled={changes.start.isPending}
                onClick={() => {
                  start(false);
                }}
              >
                {startLabel(count)}
              </Button>
              {research.data.waitingMore ? (
                <Button
                  disabled={changes.start.isPending}
                  onClick={() => {
                    start(true);
                  }}
                >
                  {rw("research.startAll")}
                </Button>
              ) : null}
            </>
          )}
          <span className="ui-small ce-research__muted">
            {rw("research.cost", { pace: RESEARCH_BATCH_CONCURRENCY })}
          </span>
        </div>
      )}
      <ApiProblem area="review" error={changes.start.error ?? changes.stop.error} />
    </div>
  );
}

/** The persona screen's section, under calibration. */
export function ResearchPanel({ personaId }: { personaId: string }) {
  return (
    <section className="ce-research-panel" aria-labelledby="research-title">
      <h2 id="research-title" className="ui-title">
        {rw("research.title")}
      </h2>
      <ResearchBody personaId={personaId} />
    </section>
  );
}
