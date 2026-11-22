/**
 * A wizard's steps (T-093, CR-114; boards Patterns, CampaignWizard,
 * TabletWizard and MobileWizard): on a desktop, numbered steps with words
 * across the top; below 1200 px "Step 2 of 5 · Persona" with a progress bar,
 * every step under All steps, since five steps do not fit across a phone.
 * Done steps show a check and open again; a step not reached yet cannot be
 * opened.
 */
import { Icon } from "@ce/ui";
import { zt } from "./messages.ts";
import { canOpen, numberOf, type WizardStep } from "./steps.ts";

export interface StepNavProps<Id extends string> {
  steps: readonly WizardStep<Id>[];
  current: Id;
  onOpen: (id: Id) => void;
}

function StepItem<Id extends string>({
  step,
  steps,
  current,
  onOpen,
}: StepNavProps<Id> & { step: WizardStep<Id> }) {
  const here = step.id === current;
  const state = step.done ? "done" : "todo";
  const title = step.optional === true ? `${step.title} · ${zt("step.optional")}` : step.title;
  const mark = (
    <span className="ce-wz-steps__mark" aria-hidden="true">
      {step.done && !here ? <Icon name="done" /> : numberOf(steps, step.id)}
    </span>
  );
  const common = {
    className: "ce-wz-steps__step",
    "data-state": state,
    "aria-current": here ? ("step" as const) : undefined,
  };
  if (here || !canOpen(steps, step.id))
    return (
      <span {...common}>
        {mark}
        {title}
      </span>
    );
  return (
    <button
      type="button"
      {...common}
      aria-label={step.done ? `${title}, ${zt("step.done")}` : undefined}
      onClick={() => {
        onOpen(step.id);
      }}
    >
      {mark}
      {title}
    </button>
  );
}

export function StepList<Id extends string>(props: StepNavProps<Id>) {
  return (
    <ol className="ce-wz-steps">
      {props.steps.map((step) => (
        <li key={step.id}>
          <StepItem step={step} {...props} />
        </li>
      ))}
    </ol>
  );
}

export function StepProgress<Id extends string>(props: StepNavProps<Id>) {
  const number = numberOf(props.steps, props.current);
  const total = props.steps.length;
  const title = props.steps.find((step) => step.id === props.current)?.title ?? "";
  return (
    <div className="ce-wz-progress">
      <span className="ui-label">{zt("progress", { number, total, title })}</span>
      <div
        className="ce-wz-progress__bar"
        role="progressbar"
        aria-label={zt("progress.label")}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={number}
      >
        <div
          className="ce-wz-progress__fill"
          style={{ width: `${String((number / total) * 100)}%` }}
        />
      </div>
      <details className="ce-wz-progress__all">
        <summary>{zt("progress.all")}</summary>
        <nav aria-label={zt("steps")}>
          <StepList {...props} />
        </nav>
      </details>
    </div>
  );
}
