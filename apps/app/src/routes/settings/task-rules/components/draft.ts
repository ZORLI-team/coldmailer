/**
 * A rule while it is being written (CR-185): numbers as they are typed, and
 * a key for each step, so that a step keeps pointing at the ones it waits
 * for while they move. `readRule` gives the content the API takes, or null
 * while something is missing.
 */
import {
  TASK_RULE_ANSWER_WAIT_HOURS,
  TASK_RULE_ANSWER_WAIT_MAX_HOURS,
  TASK_RULE_PER_DAY,
  TASK_RULE_PER_DAY_MAX,
  TASK_RULE_WAIT_DAYS,
  TASK_RULE_WAIT_MAX_DAYS,
} from "@ce/core/constants";
import type { Schemas } from "@ce/client";
import { wholeNumber } from "../../task-types/components/draft.ts";

export type RuleContent = Omit<Schemas.CreateTaskRule, "on">;
export type RuleStart = RuleContent["start"];
export type RuleLabel = RuleContent["labels"][number];

export interface StepDraft {
  readonly key: string;
  readonly typeId: string;
  readonly title: string;
  readonly details: string;
  /** The keys of the steps it waits for. */
  readonly after: readonly string[];
  readonly userId: string | null;
  readonly forProspect: boolean;
}

export interface RuleDraft extends Omit<
  RuleContent,
  "steps" | "perDay" | "waitDays" | "answerWaitsHours"
> {
  readonly steps: readonly StepDraft[];
  readonly perDay: string;
  readonly waitDays: string;
  readonly answerWaits: boolean;
  readonly answerWaitsHours: string;
}

/** Every start and label, in the order they are offered; a new one in the API must be added here. */
const STARTS: Readonly<Record<RuleStart, true>> = {
  reply_labelled: true,
  company_fits: true,
  follow_up_due: true,
  meeting_booked: true,
  no_answer: true,
};
const LABELS: Readonly<Record<RuleLabel, true>> = {
  Interested: true,
  "Meeting request": true,
  Question: true,
  Objection: true,
  "Not now": true,
  "Not interested": true,
  "Out of office": true,
  Referral: true,
  "Wrong person": true,
  Unsubscribe: true,
  "Auto-reply": true,
};
export const RULE_STARTS = Object.keys(STARTS) as RuleStart[];
export const RULE_LABELS = Object.keys(LABELS) as RuleLabel[];

let made = 0;

export function newStep(): StepDraft {
  made += 1;
  return {
    key: `step-${String(made)}`,
    ...{ typeId: "", title: "", details: "", after: [], userId: null, forProspect: false },
  };
}

export function ruleDraftOf(rule: RuleContent | null): RuleDraft {
  if (rule === null)
    return {
      ...{ name: "", start: "reply_labelled", labels: [], wantsToSee: false },
      ...{ personaIds: [], campaignIds: [], askFirst: false },
      steps: [newStep()],
      perDay: String(TASK_RULE_PER_DAY),
      waitDays: String(TASK_RULE_WAIT_DAYS),
      answerWaits: false,
      answerWaitsHours: String(TASK_RULE_ANSWER_WAIT_HOURS),
    };
  const { name, start, labels, wantsToSee, personaIds, campaignIds, askFirst } = rule;
  const keys = rule.steps.map(() => newStep().key);
  return {
    ...{ name, start, labels, wantsToSee, personaIds, campaignIds, askFirst },
    steps: rule.steps.map((step, at) => ({
      ...step,
      key: keys[at] ?? "",
      after: step.after.flatMap((each) => keys[each] ?? []),
    })),
    perDay: String(rule.perDay),
    waitDays: String(rule.waitDays),
    answerWaits: rule.answerWaitsHours !== null,
    answerWaitsHours: String(rule.answerWaitsHours ?? TASK_RULE_ANSWER_WAIT_HOURS),
  };
}

/** The numbers as the API takes them; null for one that is not right. */
export const numbersOf = (draft: RuleDraft) => ({
  perDay: wholeNumber(draft.perDay, TASK_RULE_PER_DAY_MAX),
  // Only what the start uses has to be right.
  waitDays:
    draft.start === "no_answer"
      ? wholeNumber(draft.waitDays, TASK_RULE_WAIT_MAX_DAYS)
      : TASK_RULE_WAIT_DAYS,
  answerWaitsHours:
    draft.start === "reply_labelled" && draft.answerWaits
      ? wholeNumber(draft.answerWaitsHours, TASK_RULE_ANSWER_WAIT_MAX_HOURS)
      : TASK_RULE_ANSWER_WAIT_HOURS,
});

export function readRule(draft: RuleDraft): RuleContent | null {
  const { perDay, waitDays, answerWaitsHours } = numbersOf(draft);
  const name = draft.name.trim();
  const ready = draft.steps.every(({ typeId, title }) => typeId !== "" && title.trim() !== "");
  if (name === "" || !ready || draft.steps.length === 0) return null;
  if (perDay === null || waitDays === null || answerWaitsHours === null) return null;
  const reply = draft.start === "reply_labelled";
  const keys = draft.steps.map(({ key }) => key);
  const { start, personaIds, campaignIds, askFirst } = draft;
  return {
    ...{ name, start, personaIds, campaignIds, askFirst, perDay, waitDays },
    labels: reply ? draft.labels : [],
    wantsToSee: reply && draft.wantsToSee,
    answerWaitsHours: reply && draft.answerWaits ? answerWaitsHours : null,
    steps: draft.steps.map(({ typeId, userId, forProspect, title, details, after }, at) => ({
      ...{ typeId, userId, forProspect, title: title.trim(), details: details.trim() },
      // One that was moved below the step that waited for it is no longer waited for.
      after: after.map((key) => keys.indexOf(key)).filter((each) => each >= 0 && each < at),
    })),
  };
}
