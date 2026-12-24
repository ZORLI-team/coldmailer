/**
 * Rules that add tasks (CR-185): when something happens, only if it fits,
 * do these steps. A rule is data a workspace writes and changes, like a
 * task type. What can start one is a fixed list of the product's own events,
 * and the end of a task is not among them, so rules cannot loop.
 */
import { z } from "zod";
import {
  TASK_DETAILS_MAX_CHARACTERS,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_RULE_ANSWER_WAIT_MAX_HOURS,
  TASK_RULE_CHOICES_MAX,
  TASK_RULE_PER_DAY_MAX,
  TASK_RULE_STEPS_MAX,
  TASK_RULE_WAIT_MAX_DAYS,
} from "../constants/index.ts";
import { REPLY_LABELS, type ReplyLabel } from "./replies.ts";

/** What can start a rule. */
export const TASK_RULE_STARTS = Object.freeze([
  /** A reply has its label, from an agent, the built-in AI, fixed words or a person. */
  "reply_labelled",
  /** Research accepted a company for a persona, or a person moved it back. */
  "company_fits",
  /** The day a prospect named, or a person set, to write again. */
  "follow_up_due",
  "meeting_booked",
  /** Every email of a sequence went out and nobody answered for `waitDays`. */
  "no_answer",
] as const);
export type TaskRuleStart = (typeof TASK_RULE_STARTS)[number];

/** The words a title and details may hold in braces, filled in when the rule runs. */
export const TASK_RULE_SLOTS = Object.freeze(["person", "company", "label", "date"] as const);
export type TaskRuleSlot = (typeof TASK_RULE_SLOTS)[number];

/** What came of a rule that matched: the reasons it added nothing are kept too. */
export const TASK_RULE_OUTCOMES = Object.freeze([
  "added",
  /** Tasks it added for this company before are not finished yet. */
  "already_open",
  /** It ran `perDay` times in the last 24 hours. */
  "daily_limit",
  /** One of its types is switched off. */
  "type_off",
] as const);
export type TaskRuleOutcome = (typeof TASK_RULE_OUTCOMES)[number];

const REPLY_LABEL_NAMES = Object.keys(REPLY_LABELS) as [ReplyLabel, ...ReplyLabel[]];
const label = z.string().trim().min(1).max(TASK_LABEL_MAX_CHARACTERS);
const ids = (prefix: string) =>
  z.array(z.string().startsWith(`${prefix}_`)).max(TASK_RULE_CHOICES_MAX);

export const taskRuleStepSchema = z.strictObject({
  typeId: z.string().startsWith("tty_"),
  title: label,
  details: z.string().trim().max(TASK_DETAILS_MAX_CHARACTERS),
  /** The steps before it whose results it waits for, by their place from 0. */
  after: z.array(z.number().int().nonnegative()).max(TASK_RULE_STEPS_MAX),
  /** The person who does it; null for any agent. */
  userId: z.string().min(1).nullable(),
  /** Whether a prospect will see the result; then a person always approves it. */
  forProspect: z.boolean(),
});
export type TaskRuleStep = z.output<typeof taskRuleStepSchema>;

/** Everything a workspace can change about a rule. */
export const taskRuleContentSchema = z.strictObject({
  name: label,
  start: z.enum(TASK_RULE_STARTS),
  /** Only these labels of a reply; empty for every one. */
  labels: z.array(z.enum(REPLY_LABEL_NAMES)).max(REPLY_LABEL_NAMES.length),
  /** Only a reply that asks to see something, which agents that read replies tell. */
  wantsToSee: z.boolean(),
  /** Only these personas and campaigns; empty for every one. */
  personaIds: ids("prs"),
  campaignIds: ids("cmp"),
  steps: z.array(taskRuleStepSchema).min(1).max(TASK_RULE_STEPS_MAX),
  /** A person says yes before any of it starts. */
  askFirst: z.boolean(),
  /** Runs in any 24 hours. */
  perDay: z.number().int().positive().max(TASK_RULE_PER_DAY_MAX),
  /** How long nobody must have answered, for `no_answer`. */
  waitDays: z.number().int().positive().max(TASK_RULE_WAIT_MAX_DAYS),
  /** How long the answer to the reply waits for these tasks at most; null when it does not. */
  answerWaitsHours: z.number().int().positive().max(TASK_RULE_ANSWER_WAIT_MAX_HOURS).nullable(),
});
export type TaskRuleContent = z.output<typeof taskRuleContentSchema>;

/** What does not fit together in a rule, by field, in words a person or an agent can act on. */
export function taskRuleProblems(rule: TaskRuleContent): string[] {
  const reply = rule.start === "reply_labelled";
  const early = rule.steps.flatMap(({ after }, at) =>
    after.some((each) => each >= at) ? [at] : [],
  );
  return [
    ...(reply || (rule.labels.length === 0 && !rule.wantsToSee)
      ? []
      : ["labels: only a rule that starts with a reply can ask for a label"]),
    ...(reply || rule.answerWaitsHours === null
      ? []
      : ["answerWaitsHours: only a rule that starts with a reply has an answer that can wait"]),
    ...early.map((at) => `steps[${String(at)}].after: a step can only wait for steps before it`),
  ];
}

/** `text` with its slots filled in; one with nothing to put there reads as `missing`. */
export function fillRuleSlots(
  text: string,
  words: Readonly<Partial<Record<TaskRuleSlot, string | null>>>,
  missing: Readonly<Record<TaskRuleSlot, string>>,
): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    (TASK_RULE_SLOTS as readonly string[]).includes(name)
      ? (words[name as TaskRuleSlot] ?? missing[name as TaskRuleSlot])
      : whole,
  );
}
