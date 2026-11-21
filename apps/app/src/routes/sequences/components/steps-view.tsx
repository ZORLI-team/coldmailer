/** An earlier version's steps, read only: when each leaves and its text as the prospect reads it. */
import { Step, StepList } from "@ce/ui";
import { t } from "../../../messages/index.ts";
import type { Sequence } from "../queries.ts";
import { stepDays } from "./labels.ts";
import { StepText } from "./step-text.tsx";

export function StepsView({ steps }: { steps: Sequence["steps"] }) {
  const days = stepDays(steps);
  return (
    <section className="ce-sequence__steps" aria-label={t("sequences.steps.heading")}>
      <h2 className="ui-title">{t("sequences.steps.heading")}</h2>
      <StepList>
        {steps.map((step, index) => (
          <Step
            key={step.position}
            number={step.position}
            last={index === steps.length - 1}
            title={
              index === 0
                ? t("sequences.steps.first", { day: days[index] ?? 0 })
                : t("sequences.steps.followUp", { day: days[index] ?? 0 })
            }
            note={<StepText subject={step.subject} body={step.body} />}
          />
        ))}
      </StepList>
    </section>
  );
}
