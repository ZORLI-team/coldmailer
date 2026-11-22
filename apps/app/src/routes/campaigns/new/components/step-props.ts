/** What every step of the new campaign wizard is given (T-093). */
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import type { StepId } from "./step-ids.ts";

export interface StepProps {
  steps: readonly WizardStep<StepId>[];
  current: StepId;
  /** Back to the step before; null on the first. */
  back: (() => void) | null;
}
