/**
 * Home's checklist (T-092; boards Main and MobileHome): the seven steps with
 * progress, each with what the workspace has or what the step asks for, and
 * a button to the screen that does it. The next step's button is on its
 * card, so its row has none; once every step is done the list folds away
 * (CR-123, UI-18). On a phone the steps still to do after the next one fold
 * under "N more steps".
 */
import { Button, Icon, StatusChip } from "@ce/ui";
import { useState } from "react";
import { useViewport } from "../../../components/layout/viewport.ts";
import { setupPathMode } from "../../../lib/setup-path-mode.ts";
import { ht } from "./messages.ts";
import { StepAnchor } from "./step-link.tsx";
import type { HomeStep } from "./steps.ts";

function Mark({ step }: { step: HomeStep }) {
  return (
    <span className="ui-small ce-home-step__mark" aria-hidden="true">
      {step.status === "done" ? <Icon name="done" /> : step.number}
    </span>
  );
}

function Chip({ step }: { step: HomeStep }) {
  if (step.status === "done") return <StatusChip tone="positive">{ht("done")}</StatusChip>;
  if (step.status === "waiting") return <StatusChip tone="waiting">{ht("waiting")}</StatusChip>;
  if (step.status === "unknown") return <StatusChip tone="caution">{ht("unknown")}</StatusChip>;
  return null;
}

function Row({ step, next }: { step: HomeStep; next: boolean }) {
  return (
    <li className="ce-home-step" data-status={step.status} data-next={next ? "" : undefined}>
      <Mark step={step} />
      <span className="ce-home-step__text">
        <span className="ui-label">{step.title}</span>
        <span className="ui-small ce-home-step__detail">{step.detail}</span>
        {step.status === "done" ? null : (
          <span className="ui-small ce-home-step__time">{step.guide.time}</span>
        )}
      </span>
      <Chip step={step} />
      {next ? null : (
        <Button asChild variant="secondary" className="ce-home-step__action">
          <StepAnchor
            link={step.action.link}
            onClick={step.status === "done" ? undefined : setupPathMode.start}
          >
            {step.action.label}
            <span className="sr-only">{`: ${step.title}`}</span>
          </StepAnchor>
        </Button>
      )}
    </li>
  );
}

export interface ChecklistProps {
  steps: readonly HomeStep[];
  next: HomeStep | null;
}

export function Checklist({ steps, next }: ChecklistProps) {
  const phone = useViewport() === "phone";
  const [unfolded, setUnfolded] = useState(false);
  const done = steps.filter((step) => step.status === "done").length;
  const folded = steps.filter((step) => step.status !== "done" && step !== next);
  const finished = steps.length > 0 && done === steps.length;
  const toggle = finished || (phone && folded.length > 0);
  const fold = toggle && !unfolded;
  const shown = fold ? steps.filter((step) => step.status === "done" && !finished) : steps;
  return (
    <section className="ce-home-panel ce-home-steps" aria-labelledby="home-steps">
      <div className="ce-home-steps__head">
        <h2 id="home-steps" className="ui-heading">
          {ht("setup")}
        </h2>
        <span className="ui-small ce-home-muted">
          {ht("progress", { done, total: steps.length })}
        </span>
      </div>
      <div
        className="ce-home-progress"
        role="progressbar"
        aria-label={ht("progress.label")}
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={done}
        aria-valuetext={ht("progress", { done, total: steps.length })}
      >
        <span style={{ width: `${String((done / steps.length) * 100)}%` }} />
      </div>
      {shown.length === 0 ? null : (
        <ol className="ce-home-steps__list">
          {shown.map((step) => (
            <Row key={step.id} step={step} next={step === next} />
          ))}
        </ol>
      )}
      {toggle ? (
        <Button
          variant="quiet"
          className="ce-home-steps__more"
          aria-expanded={!fold}
          onClick={() => {
            setUnfolded(!unfolded);
          }}
        >
          <Icon name="openMenu" />
          {finished
            ? ht(fold ? "allDone" : "hideDone", { count: steps.length })
            : ht(fold ? "more" : "fewer", { count: folded.length })}
        </Button>
      ) : null}
    </section>
  );
}
