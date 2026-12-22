/**
 * Home's next-step card (T-092, CR-126; boards Main and MobileHome): the
 * first step still to do, with why it matters, about how long it takes and
 * what to have ready; its button here and the prompt for an agent (both
 * ways, src/components/guide/two-ways.tsx), with a way to connect an agent
 * for whoever has none yet. Once every step is done it is the "you're set
 * up" moment: what happens from here, and the inbox, Review and Results.
 */
import { Button, TextLink } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { TwoWays } from "../../../components/guide/two-ways.tsx";
import { AGENT_PATH } from "../../../components/layout/app-nav.tsx";
import { setupPathMode } from "../../../lib/setup-path-mode.ts";
import { ht } from "./messages.ts";
import { StepAnchor } from "./step-link.tsx";
import type { HomeStep } from "./steps.ts";

export interface NextStepProps {
  step: HomeStep | null;
  total: number;
  /** Whether the "you're set up" moment tells what happens after a launch. */
  launched?: boolean;
  /** Another card above holds the one primary action (CR-151). */
  second?: boolean;
}

function SetUp({ launched }: { launched: boolean }) {
  return (
    <section className="ce-home-panel ce-home-next" aria-labelledby="home-ready">
      <h2 id="home-ready" className="ui-heading">
        {ht(launched ? "ready.heading" : "ready.where")}
      </h2>
      {launched ? (
        <>
          <p className="ui-body ce-home-muted">{ht("ready.text")}</p>
          <ol className="ce-home-next__then">
            <li className="ui-body">{ht("ready.review.text")}</li>
            <li className="ui-body">{ht("ready.inbox.text")}</li>
            <li className="ui-body">{ht("ready.results.text")}</li>
          </ol>
        </>
      ) : null}
      <div className="ce-home-next__actions">
        <Button asChild variant="primary">
          <Link to="/inbox">{ht("ready.inbox")}</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link to="/review">{ht("ready.review")}</Link>
        </Button>
        {launched ? (
          <Button asChild variant="secondary">
            <Link to="/results">{ht("ready.results")}</Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function Facts({ step }: { step: HomeStep }) {
  const rows = [
    ["next.why", step.guide.why],
    ["next.time", step.guide.time],
    ["next.ready", step.guide.ready],
  ] as const;
  return (
    <dl className="ce-home-next__facts">
      {rows.map(([label, text]) => (
        <div key={label}>
          <dt className="ui-label">{ht(label)}</dt>
          <dd className="ui-small ce-home-muted">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NextStep({ step, total, launched = false, second = false }: NextStepProps) {
  if (step === null) return <SetUp launched={launched} />;
  return (
    <section
      className="ce-home-panel ce-home-next"
      aria-label={ht("next", { number: step.number, total })}
    >
      <span className="ui-label ce-home-muted" aria-hidden="true">
        {step.status === "unknown"
          ? ht("next.unknown")
          : ht("next", { number: step.number, total })}
      </span>
      <TwoWays
        title={step.title}
        text={step.detail}
        headingLevel={2}
        prompt={step.prompt}
        action={
          <Button asChild variant={second ? "secondary" : "primary"}>
            <StepAnchor link={step.action.link} onClick={setupPathMode.start}>
              {step.action.label}
            </StepAnchor>
          </Button>
        }
      />
      <div className="ce-home-next__agent">
        <p className="ui-small ce-home-muted">{ht("next.noAgent")}</p>
        <TextLink asChild standalone size="label">
          <Link to={AGENT_PATH}>{ht("next.connectAgent")}</Link>
        </TextLink>
      </div>
      <Facts step={step} />
    </section>
  );
}
