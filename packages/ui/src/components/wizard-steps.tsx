/**
 * WizardSteps and WizardProgress: where a person stands in a wizard (T-093,
 * T-091, CR-114; boards Patterns, CampaignWizard, SetupWizard). WizardSteps
 * lists numbered steps, across the top (`row`) or down the side; a done
 * step shows a check and opens again, a step that cannot open yet is text.
 * WizardProgress is the shape below a desktop: "Step 2 of 5 · Persona", a
 * bar, and every step under a disclosure. One component for every wizard
 * (CR-120); the words come from the app.
 */
import type { ReactNode } from "react";
import { Icon } from "../icons/index.ts";
import { cn } from "../lib/cn.ts";

export interface WizardStepItem<Id extends string> {
  id: Id;
  title: string;
  done: boolean;
  /** May be passed without being done; drawn with a dashed mark. */
  optional?: boolean;
  /** Whether it can be opened now (the current step never is). */
  openable: boolean;
}

export interface WizardStepsWords {
  /** Added to an optional step's title, such as "optional". */
  optional: string;
  /** Added to a done step's name for screen readers, such as "done". */
  done: string;
}

export interface WizardStepsProps<Id extends string> {
  steps: readonly WizardStepItem<Id>[];
  current: Id;
  onOpen: (id: Id) => void;
  words: WizardStepsWords;
  /** Across the top on a desktop; down the side otherwise. */
  row?: boolean;
  className?: string;
}

function StepItem<Id extends string>({
  step,
  number,
  current,
  onOpen,
  words,
}: Omit<WizardStepsProps<Id>, "steps" | "row" | "className"> & {
  step: WizardStepItem<Id>;
  number: number;
}) {
  const here = step.id === current;
  const title = step.optional === true ? `${step.title} · ${words.optional}` : step.title;
  const mark = (
    <span className="ce-wizard-steps__mark" aria-hidden="true">
      {step.done && !here ? <Icon name="done" /> : number}
    </span>
  );
  const common = {
    className: "ce-wizard-steps__step",
    "data-state": step.done ? "done" : "todo",
    "data-optional": step.optional === true ? "true" : undefined,
    "aria-current": here ? ("step" as const) : undefined,
  };
  if (here || !step.openable)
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
      aria-label={step.done ? `${title}, ${words.done}` : undefined}
      onClick={() => {
        onOpen(step.id);
      }}
    >
      {mark}
      {title}
    </button>
  );
}

export function WizardSteps<Id extends string>({
  steps,
  row = false,
  className,
  ...item
}: WizardStepsProps<Id>) {
  return (
    <ol
      data-slot="wizard-steps"
      className={cn("ce-wizard-steps", row && "ce-wizard-steps--row", className)}
    >
      {steps.map((step, index) => (
        <li key={step.id}>
          <StepItem step={step} number={index + 1} {...item} />
        </li>
      ))}
    </ol>
  );
}

export interface WizardProgressProps<Id extends string> extends Omit<WizardStepsProps<Id>, "row"> {
  /** Where the person stands, such as "Step 2 of 5 · Persona". */
  text: ReactNode;
  /** The progress bar's name, such as "Wizard progress". */
  barLabel: string;
  /** The disclosure's summary, such as "All steps". */
  allLabel: ReactNode;
  /** The step list's navigation name, such as "Steps". */
  navLabel: string;
}

export function WizardProgress<Id extends string>({
  text,
  barLabel,
  allLabel,
  navLabel,
  className,
  ...steps
}: WizardProgressProps<Id>) {
  const number = steps.steps.findIndex((step) => step.id === steps.current) + 1;
  const total = steps.steps.length;
  return (
    <div data-slot="wizard-progress" className={cn("ce-wizard-progress", className)}>
      <span className="ui-label">{text}</span>
      <div
        className="ce-wizard-progress__bar"
        role="progressbar"
        aria-label={barLabel}
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={number}
      >
        <div
          className="ce-wizard-progress__fill"
          style={{ width: `${String((number / total) * 100)}%` }}
        />
      </div>
      <details className="ce-wizard-progress__all">
        <summary>{allLabel}</summary>
        <nav aria-label={navLabel}>
          <WizardSteps {...steps} />
        </nav>
      </details>
    </div>
  );
}
