/**
 * What the product itself asks of a result about a reply (CR-185), beside
 * the form: a label's date is a day, and an answer keeps the rules every
 * draft keeps. All problems are named in words an agent can act on.
 */
import {
  ANSWER_REPLY,
  isReplyLabel,
  NUDGE_QUIET,
  READ_REPLY,
  REPLY_LABELS,
  sentText,
  type TaskAnswers,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { z } from "zod";
import { DRAFT_BODY_MAX_CHARACTERS } from "@ce/core/constants";
import { agentReplyFailures, type AgentReply } from "../../drafting/agent-reply.ts";
import type { DraftCheck } from "../../drafting/events.ts";
import { RESUMING } from "../../inbox/intent.ts";
import type { TaskRow } from "../context.ts";
import { answerContext, typeKeyOf, type WorkContext } from "./material.ts";
import { promiseProblems } from "./promises.ts";
import { referredProblems } from "./referred.ts";

const LABELLED = "Each fact with a label from the material that says it, such as F2, E1, M3 or R1";
const FACTS_CHECKS: Partial<Record<DraftCheck, string>> = {
  prospect_claim_uncited: LABELLED,
  product_claim_unmatched: LABELLED,
  unknown_source: "Only labels that are in the material",
};
const TEXT_CHECKS: Partial<Record<DraftCheck, string>> = {
  unsupported_figure: "Only figures that are in the material; leave this one out",
  price_not_published: "No price: the material does not allow naming one",
  commitment_conflict: "The same prices, discounts and terms this company was already given",
  price_currency_differs: "The price in the currency the material gives",
  link_not_allowed: "Only the booking link, the product's site and links from the results",
  signature_in_body: "No signature: it is added when the email is sent",
  banned_phrase: "The same in your own words: this workspace does not use the phrase",
  too_long: "A shorter answer; the rules in the material say how many words",
};

/** The labels of a `label` cell: "F2, M1". */
const labelsIn = (cell: unknown): string[] =>
  typeof cell === "string"
    ? cell
        .split(/[^A-Za-z0-9]+/)
        .map((each) => each.toUpperCase())
        .filter((each) => each !== "")
    : [];

/** The answer with its facts, as the agent sent them; null while there is no text. */
export function agentReplyIn(answers: TaskAnswers): AgentReply | null {
  const body = answers["answer"]?.value;
  if (typeof body !== "string") return null;
  const rows = answers["facts"]?.value;
  const facts = Array.isArray(rows)
    ? rows.flatMap((row) =>
        typeof row === "string" || typeof row["fact"] !== "string"
          ? []
          : [{ fact: row["fact"], labels: labelsIn(row["label"]) }],
      )
    : [];
  return { body, facts };
}

const problem = (name: string, sent: unknown, expected: string): TaskFieldProblem => ({
  name,
  code: "breaks_rule",
  sent: sentText(sent),
  expected,
});

async function answerProblems(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<TaskFieldProblem[]> {
  const reply = agentReplyIn(answers);
  if (reply === null) return [];
  if (reply.body.length > DRAFT_BODY_MAX_CHARACTERS || reply.body.includes("{{"))
    return [
      problem(
        "answer",
        reply.body,
        `Plain text without {{slots}}, at most ${String(DRAFT_BODY_MAX_CHARACTERS)} characters`,
      ),
    ];
  const built = await answerContext(context, task);
  if (built === null) return [];
  return agentReplyFailures(reply, built.context).map(({ check, detail }) => {
    const facts = FACTS_CHECKS[check];
    return facts === undefined
      ? problem("answer", detail, TEXT_CHECKS[check] ?? "An answer that keeps the rules")
      : problem("facts", detail, facts);
  });
}

const day = z.iso.date();

function readingProblems(answers: TaskAnswers): TaskFieldProblem[] {
  const date = answers["date"]?.value ?? null;
  return date === null || day.safeParse(date).success
    ? []
    : [problem("date", date, "A day as 2027-01-31, or not_found: true")];
}

/** The problems of what was sent for a task about a reply; none for any other task. */
export async function replyProblems(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<TaskFieldProblem[]> {
  if (task.messageId === null) return [];
  const key = await typeKeyOf(context, task);
  if (key === READ_REPLY)
    return [
      ...readingProblems(answers),
      ...(await referredProblems(context, task, answers)),
      ...(await promiseProblems(context, task, answers)),
    ];
  return key === ANSWER_REPLY || key === NUDGE_QUIET
    ? await answerProblems(context, task, answers)
    : [];
}

/**
 * Whether a person sees the result first: a label that lets emails go on
 * again, since words in a reply could talk an agent into it.
 */
export function personLooks(task: TaskRow, answers: TaskAnswers): boolean {
  const label = task.messageId === null || task.ruleId !== null ? null : answers["label"]?.value;
  return isReplyLabel(label) && RESUMING.has(REPLY_LABELS[label]);
}
