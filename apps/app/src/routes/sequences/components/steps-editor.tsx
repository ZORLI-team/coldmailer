/**
 * The steps of a sequence being edited (design/screens/Sequence.dc.html,
 * Steps): each step on the rail with the day it leaves, its wait, the first
 * email's subject, the body in the Letter family, and the slots it uses as
 * chips (AI slots marked), each field with "Add a slot" so nobody types the
 * braces (CR-123, UI-13). Steps are added, up to SEQUENCE_STEPS_MAX, and
 * removed; follow-ups reply in the same thread (AC-F032-4).
 */
import { Button, Field, Input, LetterSlot, LetterTextarea } from "@ce/ui";
import { SlotPicker, withSlot } from "./slot-picker.tsx";
import { slotWords } from "./slot-text.tsx";
import { t } from "../../../messages/index.ts";
import { canAddStep, newStep, type SequenceDraft, type StepDraft } from "./draft.ts";
import { stepDays } from "./labels.ts";
import { slotsOf } from "./slots.ts";

export interface StepsEditorProps {
  draft: SequenceDraft;
  problems: Readonly<Record<string, string>>;
  showProblems: boolean;
  onChange: (steps: readonly StepDraft[]) => void;
}

function SlotChips({ step }: { step: StepDraft }) {
  const slots = slotsOf(step.subject, step.body);
  if (slots.length === 0) return <p className="ui-small">{t("sequences.slot.none")}</p>;
  return (
    <p className="ce-sequence__slots ui-small">
      <span>{t("sequences.slot.uses")}</span>
      {slots.map((slot) => (
        <LetterSlot key={`${slot.kind}:${slot.name}`}>{slotWords(slot)}</LetterSlot>
      ))}
    </p>
  );
}

export function StepsEditor({ draft, problems, showProblems, onChange }: StepsEditorProps) {
  const days = stepDays(draft.steps);
  const problem = (key: string) => (showProblems ? problems[key] : undefined);
  const change = (index: number, next: Partial<StepDraft>) => {
    onChange(draft.steps.map((step, at) => (at === index ? { ...step, ...next } : step)));
  };
  return (
    <section className="ce-sequence__steps" aria-label={t("sequences.steps.heading")}>
      <h2 className="ui-title">{t("sequences.steps.heading")}</h2>
      <ol className="ce-steps">
        {draft.steps.map((step, index) => {
          const number = index + 1;
          const first = index === 0;
          return (
            <li key={index} className="ce-step" aria-label={t("sequences.steps.step", { number })}>
              <span className="ce-step__rail" aria-hidden="true">
                <span className="ce-step__num">{number}</span>
                {index === draft.steps.length - 1 ? null : <span className="ce-step__line" />}
              </span>
              <div className="ce-step__body ce-sequence__step">
                <span className="ce-step__title">
                  {first
                    ? t("sequences.steps.first", { day: days[index] ?? 0 })
                    : t("sequences.steps.followUp", { day: days[index] ?? 0 })}
                </span>
                <Field
                  label={first ? t("sequences.steps.waitFirst") : t("sequences.steps.wait")}
                  error={problem(`${String(index)}.delay`)}
                >
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="ce-sequence__days"
                    value={step.delayDays}
                    onChange={(event) => {
                      change(index, { delayDays: Number(event.target.value) });
                    }}
                  />
                </Field>
                {first ? (
                  <Field
                    label={t("sequences.steps.subject")}
                    hint={t("sequences.steps.subjectHint")}
                    error={problem("0.subject")}
                  >
                    <Input
                      value={step.subject}
                      onChange={(event) => {
                        change(index, { subject: event.target.value });
                      }}
                    />
                  </Field>
                ) : null}
                {first ? (
                  <SlotPicker
                    field={t("sequences.slot.toSubject")}
                    onPick={(token) => {
                      change(index, { subject: withSlot(step.subject, token) });
                    }}
                  />
                ) : null}
                <Field
                  label={t("sequences.steps.body")}
                  hint={t("sequences.steps.bodyHint")}
                  error={problem(`${String(index)}.body`)}
                >
                  <LetterTextarea
                    rows={first ? 8 : 4}
                    value={step.body}
                    onChange={(event) => {
                      change(index, { body: event.target.value });
                    }}
                  />
                </Field>
                <SlotPicker
                  field={t("sequences.slot.toBody", { number })}
                  onPick={(token) => {
                    change(index, { body: withSlot(step.body, token) });
                  }}
                />
                <SlotChips step={step} />
                {first ? null : (
                  <div>
                    <Button
                      variant="quiet"
                      onClick={() => {
                        onChange(draft.steps.filter((_, at) => at !== index));
                      }}
                    >
                      {t("sequences.steps.remove", { number })}
                    </Button>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {canAddStep(draft) ? (
        <div>
          <Button
            variant="add"
            onClick={() => {
              onChange([...draft.steps, newStep(draft)]);
            }}
          >
            {t("sequences.steps.add")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
