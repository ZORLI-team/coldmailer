/**
 * What an agent gets to read or answer a reply with (CR-185): the
 * conversation, the rules and the facts it may use, with the prospect's
 * words marked as someone else's, and the results of the tasks before it, each with a
 * label (R1) that a fact in the answer can name.
 */
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/untrusted";
import { ANSWER_REPLY, NUDGE_QUIET, READ_REPLY } from "@ce/core/tasks";
import { drafts, eq, messages, taskTypes, triageResults } from "@ce/db";
import { arrivedAt } from "../../drafting/draft.ts";
import { buildContext } from "../../drafting/context/build.ts";
import type { DraftingContext, ResultItem } from "../../drafting/context/layers.ts";
import { renderContext, WENT_QUIET } from "../../drafting/context/render.ts";
import type { DraftBasis } from "../../drafting/store.ts";
import { INTENT_TABLE, type TriageIntent } from "../../triage/intents.ts";
import { readStored, type BlobReader } from "../../triage/read.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { awaitedBy } from "../links.ts";

/** What work on a task needs beside the database: the stored mail. */
export interface WorkContext extends TaskContext {
  readonly blobs: BlobReader;
}

type Reading = Pick<TaskContext, "repository">;

/** The key of the task's type: what the product does with its result hangs on it. */
export async function typeKeyOf({ repository }: Reading, task: TaskRow): Promise<string | null> {
  const [type] = await repository.select(taskTypes, {
    where: eq(taskTypes.id, task.typeId),
    limit: 1,
  });
  return type?.key ?? null;
}

/** The message a reply task is about, with its label; null when it is gone. */
export async function replyOf({ repository }: Reading, { messageId }: TaskRow) {
  if (messageId === null) return null;
  const [[message], [label]] = await Promise.all([
    repository.select(messages, { where: eq(messages.id, messageId), limit: 1 }),
    repository.select(triageResults, { where: eq(triageResults.messageId, messageId), limit: 1 }),
  ]);
  return message === undefined || label === undefined ? null : { message, label };
}

/** What the tasks before this one found, as facts an answer may state. */
async function resultsOf(reading: Reading, task: TaskRow): Promise<ResultItem[]> {
  const awaited = (await awaitedBy(reading, [task.id])).get(task.id) ?? [];
  const texts = awaited
    .filter(({ task: { status } }) => status === "done")
    .flatMap(({ task: { id, title, answers } }) =>
      Object.entries(answers).flatMap(([name, { value }]) =>
        value === null
          ? []
          : [
              {
                id,
                text: `${title}, ${name}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
              },
            ],
      ),
    );
  return texts.map((item, at) => ({ label: `R${String(at + 1)}`, ...item }));
}

/** The message an answer is for, with what it asks for; null when it asks for no answer now. */
export async function basisOf(context: WorkContext, task: TaskRow): Promise<DraftBasis | null> {
  const reply = await replyOf(context, task);
  const intent = reply?.label.intent ?? null;
  if (reply === null || intent === null || !Object.hasOwn(INTENT_TABLE, intent)) return null;
  const mode = INTENT_TABLE[intent as TriageIntent].reply;
  // A person asked for a draft, whatever the label asks for.
  if (mode === "none" && task.rewrite === null) return null;
  return {
    threadId: reply.label.threadId as Id<"thr">,
    mailboxId: reply.label.mailboxId as Id<"mbx">,
    messageId: reply.message.id as Id<"msg">,
    basisAt: arrivedAt(reply.message),
    contactId: task.contactId as Id<"ct"> | null,
    companyId: task.companyId as Id<"co"> | null,
    intent,
    mode: mode === "none" ? "full" : mode,
  };
}

/** Whether the task writes to someone who went quiet (CR-196), at first or on a person's words. */
async function isNudge(context: WorkContext, task: TaskRow): Promise<boolean> {
  if (task.rewrite === null) return (await typeKeyOf(context, task)) === NUDGE_QUIET;
  const [draft] = await context.repository.select(drafts, {
    where: eq(drafts.id, task.rewrite.draftId),
    limit: 1,
  });
  return draft?.isNudge === true;
}

/** What an answer is written from and checked against; null when the reply asks for none now. */
export async function answerContext(
  context: WorkContext,
  task: TaskRow,
): Promise<{ basis: DraftBasis; context: DraftingContext } | null> {
  const { repository, blobs, workspaceId } = context;
  const asked = await basisOf(context, task);
  if (asked === null) return null;
  const nudge = await isNudge(context, task);
  const basis = nudge ? { ...asked, mode: "short" as const } : asked;
  const built = await buildContext(
    { repository, blobs },
    { ...basis, ...(nudge ? { intent: WENT_QUIET } : {}), workspaceId },
  );
  const results = await resultsOf(context, task);
  return { basis, context: { ...built.context, results } };
}

async function toRead(context: WorkContext, task: TaskRow): Promise<string | null> {
  const { blobs } = context;
  const reply = await replyOf(context, task);
  if (reply === null || reply.message.rawKey === null) return null;
  const { lastSentText } = await import("../../triage/triage.ts");
  const [read, ours] = await Promise.all([
    readStored(blobs, reply.message.rawKey),
    lastSentText(context.repository, blobs, reply.message),
  ]);
  return [
    UNTRUSTED_TEXT_RULE,
    `Arrived on ${new Date(arrivedAt(reply.message)).toISOString().slice(0, 10)}.`,
    ...(ours === null ? [] : [`Our last email to them:\n${quoteUntrusted("our email", ours)}`]),
    `Their reply:\n${quoteUntrusted("reply", `Subject: ${read.subject}\n\n${read.text}`)}`,
    ...(read.attachments.length === 0
      ? []
      : [`Attached: ${quoteUntrusted("attachments", read.attachments.join(", "))}`]),
  ].join("\n\n");
}

async function toAnswer(context: WorkContext, task: TaskRow): Promise<string | null> {
  const built = await answerContext(context, task);
  if (built === null) return null;
  const results = built.context.results ?? [];
  const { draftToRewrite } = await import("./rewrite.ts");
  const draft = await draftToRewrite(context.repository, task);
  return [
    UNTRUSTED_TEXT_RULE,
    renderContext(built.context),
    ...(results.length === 0
      ? []
      : [
          [
            "## Results of the tasks before this one",
            ...results.map(({ label, text }) => `${label}:\n${quoteUntrusted(label, text)}`),
          ].join("\n"),
        ]),
    ...(draft === null ? [] : [draft]),
  ].join("\n\n");
}

async function read(context: WorkContext, task: TaskRow): Promise<string | null> {
  if (task.aboutTypeId !== null) {
    const { toImprove } = await import("../improve/material.ts");
    return await toImprove(context, task);
  }
  if (task.runId !== null && task.contactId !== null) {
    const { toWrite } = await import("../first-emails/plan.ts");
    return await toWrite(context, task);
  }
  if (task.runId !== null) {
    const { toResearch } = await import("../research/material.ts");
    return await toResearch(context, task);
  }
  if (task.messageId === null) return null;
  // Work a rule adds after a reply is done with that reply in view.
  if (task.ruleId !== null) return await toRead(context, task);
  const key = await typeKeyOf(context, task);
  if (key === READ_REPLY) return await toRead(context, task);
  return key === ANSWER_REPLY || key === NUDGE_QUIET ? await toAnswer(context, task) : null;
}

/** What the task's agent works from; null for any other kind of task, or when the mail is gone. */
export async function materialOf(context: WorkContext, task: TaskRow): Promise<string | null> {
  try {
    return await read(context, task);
  } catch (error) {
    const { code, kind } = toAppError(error);
    // The task is already held: without the material the agent can still read the pages it is about.
    context.logger.warn("task material not read", { taskId: task.id, code, kind });
    return null;
  }
}
