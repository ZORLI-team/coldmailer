/**
 * Done (T-091; board AdminDone): a health check from the deployment checks
 * (`POST /v1/deployment/checks/{check}`, run as the page opens and again on
 * Test all again), what to do next, and the one thing this page cannot see:
 * whether MASTER_KEY is a secret or a plain-text variable in Cloudflare.
 */
import { useSaaSAuth, useSaaSWorkspaces } from "@buildbase/sdk/react";
import { Button, cn, Icon, Notice, StatusChip } from "@ce/ui";
import { ActionCard, ActionCardGrid } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { problemText } from "../../../../components/problem/api-problem.tsx";
import { HOME_SECTION } from "../../../../config/public-paths.ts";
import { useChecks, type Check, type CheckState } from "../../../settings/deployment/queries.ts";
import { WorkerName } from "./code-step.tsx";
import { WizardHeader, withNode } from "./frame.tsx";
import { wt, type WizardKey } from "./messages.ts";

const HEALTH: readonly { check: Check; label: WizardKey }[] = [
  { check: "vault", label: "done.row.vault" },
  { check: "buildbase", label: "done.row.buildbase" },
  { check: "webhook_secret", label: "done.row.webhook" },
  { check: "api_token", label: "done.row.workspaces" },
  { check: "mcp", label: "done.row.mcp" },
];

type Tone = "positive" | "critical" | "caution" | "neutral";

function stateOf(check: Check, state: CheckState | undefined): { tone: Tone; text: string } {
  if (state === undefined || state.running)
    return { tone: "neutral", text: wt("done.state.running") };
  if (state.error !== null) return { tone: "critical", text: wt("done.state.error") };
  const result = state.result;
  if (result === null) return { tone: "neutral", text: wt("done.state.running") };
  if (result.status === "off") return { tone: "neutral", text: wt("done.state.off") };
  if (result.status === "fail") return { tone: "critical", text: wt("done.state.fail") };
  const count = result.details["workspaces"];
  if (check === "api_token" && typeof count === "number")
    return { tone: "positive", text: wt("done.state.workspaces", { count }) };
  return { tone: "positive", text: wt("done.state.pass") };
}

export interface DonePageProps {
  worker: string | null;
  signedInAs: string | null;
  agentsDone: boolean;
  onAgents: () => void;
  onReview: () => void;
}

export function DonePage({ worker, signedInAs, agentsDone, onAgents, onReview }: DonePageProps) {
  const { openWorkspaceSettings } = useSaaSAuth();
  const inWorkspace = useSaaSWorkspaces().currentWorkspace !== null;
  const { states, run } = useChecks();
  const runAll = useCallback(() => Promise.all(HEALTH.map(({ check }) => run(check))), [run]);
  // Everything on this page was checked just now.
  useEffect(() => {
    void runAll();
  }, [runAll]);
  const failed = HEALTH.some(({ check }) => stateOf(check, states[check]).tone === "critical");
  const running = HEALTH.some(({ check }) => states[check]?.running === true);

  return (
    <div className="ce-wizard">
      <WizardHeader where={wt("header.complete")} signedInAs={signedInAs} />
      <div className="ce-wizard__page">
        <div className="ce-wizard__intro">
          <span
            className={cn("ce-wizard__done-icon", failed && "ce-wizard__done-icon--caution")}
            aria-hidden="true"
          >
            <Icon name={failed ? "needsYou" : "done"} />
          </span>
          <h1 className="ui-display">{wt(failed ? "done.titleFailed" : "done.title")}</h1>
          <p className="ui-body ce-wizard__why">{wt(failed ? "done.textFailed" : "done.text")}</p>
        </div>

        <section className="ce-wizard__section" aria-labelledby="ce-wizard-checks">
          <div className="ce-wizard__section-head">
            <h2 id="ce-wizard-checks" className="ui-heading">
              {wt("done.checks")}
            </h2>
            <Button
              disabled={running}
              onClick={() => {
                void runAll();
              }}
            >
              {running ? wt("done.againBusy") : wt("done.again")}
            </Button>
          </div>
          <ul className="ce-wizard__list ce-wizard__health">
            {HEALTH.map(({ check, label }) => {
              const { tone, text } = stateOf(check, states[check]);
              const problem = states[check]?.result?.problem ?? states[check]?.error ?? null;
              return (
                <li key={check}>
                  <span className="ui-body">{wt(label)}</span>
                  <StatusChip tone={tone} title={problem?.message}>
                    {text}
                  </StatusChip>
                </li>
              );
            })}
            <li>
              <span className="ui-body">{wt("done.row.secret")}</span>
              <StatusChip tone="caution">{wt("done.state.secret")}</StatusChip>
            </li>
          </ul>
          <ProblemLines states={states} />
        </section>

        <section className="ce-wizard__section" aria-labelledby="ce-wizard-next">
          <h2 id="ce-wizard-next" className="ui-heading">
            {wt("done.next")}
          </h2>
          <ActionCardGrid className="ce-wizard__next">
            <li>
              <ActionCard
                asChild
                primary
                title={wt("done.next.workspace.title")}
                detail={wt("done.next.workspace.text")}
              >
                <Link to={APP_ROUTES.section} params={{ section: HOME_SECTION }} />
              </ActionCard>
            </li>
            <li>
              {/* Straight to Members when a workspace is chosen (CR-123, UI-4). */}
              {inWorkspace ? (
                <ActionCard
                  title={wt("done.next.team.title")}
                  detail={wt("done.next.team.text")}
                  onClick={() => {
                    openWorkspaceSettings("users");
                  }}
                />
              ) : (
                <ActionCard
                  asChild
                  title={wt("done.next.team.title")}
                  detail={wt("done.next.team.text")}
                >
                  <Link to={APP_ROUTES.settings} />
                </ActionCard>
              )}
            </li>
            {agentsDone ? null : (
              <li>
                <ActionCard
                  title={wt("done.next.agents.title")}
                  detail={wt("done.next.agents.text")}
                  onClick={onAgents}
                />
              </li>
            )}
            <li>
              <ActionCard
                asChild
                title={wt("done.next.deployment.title")}
                detail={wt("done.next.deployment.text")}
              >
                <Link to={APP_ROUTES.deployment} />
              </ActionCard>
            </li>
          </ActionCardGrid>
        </section>

        <Notice tone="caution" title={wt("done.secret.title")}>
          {wt("done.secret.text")}
          <details className="ce-wizard__more">
            <summary>{wt("done.secret.how")}</summary>
            <p className="ui-small">
              {withNode(wt("done.secret.step"), "worker", <WorkerName name={worker} />)}
            </p>
          </details>
        </Notice>

        <div>
          <Button variant="secondary" onClick={onReview}>
            {wt("done.review")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Why a check did not pass, as the API said it, so the admin knows what to fix. */
function ProblemLines({ states }: { states: Partial<Record<Check, CheckState>> }) {
  const lines = HEALTH.flatMap(({ check, label }) => {
    const state = states[check];
    if (state === undefined || state.running) return [];
    const message =
      (state.error === null ? undefined : problemText(state.error, "setup")) ??
      (state.result?.status === "fail" ? state.result.problem?.message : undefined);
    return message === undefined ? [] : [{ check, text: `${wt(label)}: ${message}` }];
  });
  if (lines.length === 0) return null;
  return (
    <ul className="ui-small ce-wizard__status">
      {lines.map((line) => (
        <li key={line.check}>{line.text}</li>
      ))}
    </ul>
  );
}
