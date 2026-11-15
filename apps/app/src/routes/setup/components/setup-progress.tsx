/** Where first-run setup stands, as four steps. */
import { Step, StepList } from "@ce/ui";
import { t } from "../../../messages/index.ts";

export interface SetupProgressProps {
  accessDone: boolean;
  buildBaseDone: boolean;
  adminDone: boolean;
  webhookDone: boolean;
}

export function SetupProgress({
  accessDone,
  buildBaseDone,
  adminDone,
  webhookDone,
}: SetupProgressProps) {
  return (
    <StepList aria-label={t("setup.progressLabel")}>
      <Step number={1} title={t("setup.step.access")} done={accessDone} />
      <Step number={2} title={t("setup.step.buildbase")} done={buildBaseDone} />
      <Step number={3} title={t("setup.step.admin")} done={adminDone} />
      <Step number={4} title={t("setup.step.webhook")} done={webhookDone} last />
    </StepList>
  );
}
