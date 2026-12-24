/**
 * What our last email in a conversation promised (CR-186): the agent that
 * reads the prospect's reply names it, and it becomes a suggestion on the
 * company's account for a person to keep or dismiss, as the ones the fixed
 * rules find in old mail. It is asked only when we already answered them
 * once: a campaign's own first email says the same to everyone.
 */
import { TASK_FIELDS_MAX } from "@ce/core/constants";
import {
  OUR_PROMISES,
  PROMISE_KINDS,
  sentText,
  type PromiseKind,
  type TaskAnswers,
  type TaskField,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import { and, eq, lt, messages, threads, type Row } from "@ce/db";
import { commitmentsIn } from "../../accounts/parse.ts";
import { foldText, narrowSuggestions } from "../../accounts/suggest.ts";
import { knownOf, suggestionWrites } from "../../accounts/suggest-message.ts";
import { readStored } from "../../triage/read.ts";
import { lastSentBefore } from "../../triage/triage.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import type { HandlerBatch } from "./apply.ts";
import { replyOf, type WorkContext } from "./material.ts";

type MessageRow = Row<typeof messages>;
type Reading = Pick<TaskContext, "repository">;

/** Our email before the reply when it answered an earlier one of theirs; else null. */
async function ourAnswerBefore(
  { repository }: Reading,
  reply: MessageRow,
): Promise<MessageRow | null> {
  const ours = await lastSentBefore(repository, reply);
  if (ours?.threadId == null || ours.rawKey === null) return null;
  const [earlier] = await repository.select(messages, {
    where: and(
      eq(messages.threadId, ours.threadId),
      eq(messages.direction, "inbound"),
      lt(messages.createdAt, ours.createdAt),
    ),
    limit: 1,
  });
  return earlier === undefined ? null : ours;
}

/** The reading's form with our promises asked too; undefined to use the type's own form. */
export async function formWithPromises(
  reading: Reading,
  messageId: string,
  fields: readonly TaskField[],
): Promise<TaskField[] | undefined> {
  if (fields.length >= TASK_FIELDS_MAX || fields.some(({ name }) => name === OUR_PROMISES.name))
    return undefined;
  const [reply] = await reading.repository.select(messages, {
    where: eq(messages.id, messageId),
    limit: 1,
  });
  if (reply === undefined || (await ourAnswerBefore(reading, reply)) === null) return undefined;
  return [...fields, OUR_PROMISES];
}

interface Said {
  readonly kind: PromiseKind | null;
  readonly text: string;
}

function saidIn(answers: TaskAnswers): Said[] {
  const rows = answers[OUR_PROMISES.name]?.value;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (typeof row === "string" || typeof row["said"] !== "string") return [];
    const kind = PROMISE_KINDS.find((each) => each === row["kind"]) ?? null;
    return [{ kind, text: row["said"].trim() }];
  });
}

async function ourEmail(context: WorkContext, task: TaskRow) {
  const reply = await replyOf(context, task);
  const message = reply === null ? null : await ourAnswerBefore(context, reply.message);
  if (message?.rawKey == null) return null;
  const { subject, text } = await readStored(context.blobs, message.rawKey);
  return { message, subject, text };
}

/** What is wrong with the promises named: each is a sentence of our email, with a known kind. */
export async function promiseProblems(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<TaskFieldProblem[]> {
  const said = saidIn(answers);
  if (said.length === 0) return [];
  const email = await ourEmail(context, task);
  if (email === null) return [];
  const words = foldText(email.text);
  const problem = (sent: string, expected: string): TaskFieldProblem => ({
    name: OUR_PROMISES.name,
    code: "breaks_rule",
    sent: sentText(sent),
    expected,
  });
  return said.flatMap(({ kind, text }) => [
    ...(text !== "" && words.includes(foldText(text))
      ? []
      : [problem(text, "A sentence copied exactly from our last email in the material")]),
    ...(kind === null ? [problem(text, `A kind that is one of: ${PROMISE_KINDS.join(", ")}`)] : []),
  ]);
}

/** Keeps the promises as suggestions on the company's account; those already known are left out. */
export async function applyPromises(
  context: WorkContext,
  { repository, sink }: HandlerBatch,
  task: TaskRow,
): Promise<void> {
  const said = saidIn(task.answers);
  if (said.length === 0) return;
  const email = await ourEmail(context, task);
  if (email?.message.threadId == null) return;
  const { message, subject, text } = email;
  const [thread] = await repository.select(threads, {
    where: eq(threads.id, message.threadId ?? ""),
    limit: 1,
  });
  const companyId = thread?.companyId ?? null;
  if (companyId === null) return;
  const suggestions = narrowSuggestions(
    {
      commitments: said.flatMap(({ kind, text: words }) =>
        kind === null ? [] : [{ kind, text: words, value: null }],
      ),
    },
    {
      subject,
      text,
      ruled: commitmentsIn(text),
      known: await knownOf(repository, companyId, message.mailboxId),
    },
  );
  const input = { message, companyId, suggestions, origin: "agent" as const };
  for (const query of await suggestionWrites(repository, input)) sink.add(query);
}
