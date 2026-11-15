/**
 * The setup checklist (D-024): what is done and what is left, in the order a
 * person works through it. A step the page cannot know yet (before the setup
 * code) says so instead of guessing.
 */
import { Step, StepList } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

/** `unknown`: checked only after the setup code; `problem`: needs fixing outside the app. */
export type StepState = "done" | "todo" | "unknown" | "problem";

export interface ChecklistItem {
  title: MessageKey;
  state: StepState;
  /** A note in place of the state's own word, for example where the app origins come from. */
  note?: string;
}

const NOTE: Record<StepState, MessageKey> = {
  done: "setup.checklist.done",
  todo: "setup.checklist.todo",
  unknown: "setup.checklist.unknown",
  problem: "setup.checklist.vaultMissing",
};

export function SetupProgress({ items }: { items: readonly ChecklistItem[] }) {
  return (
    <StepList aria-label={t("setup.progressLabel")}>
      {items.map((item, index) => (
        <Step
          key={item.title}
          number={index + 1}
          title={t(item.title)}
          note={item.note ?? t(NOTE[item.state])}
          done={item.state === "done"}
          last={index === items.length - 1}
        />
      ))}
    </StepList>
  );
}
