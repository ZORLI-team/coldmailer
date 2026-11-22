/**
 * Home's next-step card (T-092; boards Main and MobileHome): the first step
 * still to do, with its button here and the prompt for an agent (both ways,
 * src/components/guide/two-ways.tsx). Once every step is done it points to
 * the inbox and Review instead.
 */
import { Button } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { TwoWays } from "../../../components/guide/two-ways.tsx";
import { ht } from "./messages.ts";
import { StepAnchor } from "./step-link.tsx";
import type { HomeStep } from "./steps.ts";

export interface NextStepProps {
  step: HomeStep | null;
  total: number;
}

export function NextStep({ step, total }: NextStepProps) {
  if (step === null)
    return (
      <section className="ce-home-panel ce-home-next" aria-labelledby="home-ready">
        <h2 id="home-ready" className="ui-heading">
          {ht("ready.heading")}
        </h2>
        <div className="ce-home-next__actions">
          <Button asChild variant="primary">
            <Link to="/inbox">{ht("ready.inbox")}</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/review">{ht("ready.review")}</Link>
          </Button>
        </div>
      </section>
    );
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
          <Button asChild variant="primary">
            <StepAnchor link={step.action.link}>{step.action.label}</StepAnchor>
          </Button>
        }
      />
    </section>
  );
}
