/**
 * Acting on a finished task about a reply (CR-185): its label is set as if
 * picked in the inbox, and its answer becomes the conversation's draft,
 * which a person approves there, or the next version of the one it was asked
 * to write again (CR-186). All decide from what is stored now, so
 * an event that arrives twice, or after the prospect wrote again, changes
 * nothing more.
 */
import { ANSWER_REPLY, isReplyLabel, NUDGE_QUIET, READ_REPLY, REPLY_LABELS } from "@ce/core/tasks";
import type { TaskAnswers } from "@ce/core/tasks";
import {
  and,
  desc,
  eq,
  inArray,
  taskHistory,
  type ScopedRepository,
  type TriageDetails,
} from "@ce/db";
import { z } from "zod";
import { AGENT_TEXT, AGENT_WRITER } from "../../approval/written.ts";
import { PERSON_EDIT, PERSON_WRITER } from "../../approval/store.ts";
import { agentReplyFailures, draftAnswerOf } from "../../drafting/agent-reply.ts";
import { landReply } from "../../drafting/draft.ts";
import { writeRun, type BatchSink } from "../../drafting/store.ts";
import { labelMessage } from "../../inbox/intent.ts";
import type { TaskRow } from "../context.ts";
import { stillQuiet } from "../nudges/quiet.ts";
import { agentsById } from "../list.ts";
import { agentReplyIn } from "./check.ts";
import { answerContext, replyOf, typeKeyOf, type WorkContext } from "./material.ts";
import { applyPromises } from "./promises.ts";
import { referredIn } from "./referred.ts";
import { landRewrite } from "./rewrite.ts";

/** What the event's handler commits by itself, with the mark that it ran. */
export interface HandlerBatch {
  readonly repository: ScopedRepository;
  readonly sink: BatchSink;
}

export interface Author {
  readonly person: boolean;
  /** The person who finished or approved it, else the one whose agent did it. */
  readonly userId: string;
}

/** Who a finished task's result counts as written by. */
export async function authorOf(context: WorkContext, task: TaskRow): Promise<Author> {
  const [line] = await context.repository.select(taskHistory, {
    where: and(
      eq(taskHistory.taskId, task.id),
      inArray(taskHistory.kind, ["finished", "approved"]),
    ),
    orderBy: [desc(taskHistory.version)],
    limit: 1,
  });
  const userId = line?.userId ?? null;
  if (userId !== null) return { person: true, userId };
  const agents = await agentsById(context, [task.lastAgentId]);
  return {
    person: false,
    userId: agents.get(task.lastAgentId ?? "")?.userId ?? task.createdBy,
  };
}

const textIn = (answers: TaskAnswers, name: string): string | null => {
  const value = answers[name]?.value;
  return typeof value === "string" ? value : null;
};

function detailsIn(answers: TaskAnswers, before: TriageDetails | null): TriageDetails {
  const intent = textIn(answers, "label");
  const named = textIn(answers, "date");
  const date = z.iso.date().safeParse(named).success ? named : null;
  const questions = answers["questions"]?.value;
  return {
    questions: Array.isArray(questions)
      ? questions.filter((each): each is string => typeof each === "string")
      : [],
    proposedTimes: before?.proposedTimes ?? [],
    returnDate: intent === "Out of office" ? date : null,
    referral: referredIn(answers) ?? before?.referral ?? null,
    followUpDate: intent === "Not now" ? date : null,
    language: before?.language ?? null,
    wantsToSee: answers["wants_to_see"]?.value === true,
  };
}

async function applyLabel(context: WorkContext, task: TaskRow): Promise<void> {
  const label = textIn(task.answers, "label");
  const reply = await replyOf(context, task);
  // Labelled meanwhile, by a person or by this very result.
  if (reply === null || reply.label.status === "completed" || !isReplyLabel(label)) return;
  const author = await authorOf(context, task);
  await labelMessage(context, reply.label, {
    intent: REPLY_LABELS[label],
    source: author.person ? "person" : "agent",
    by: author.userId,
    actor: author.person ? author.userId : null,
    reading: {
      summary: textIn(task.answers, "summary"),
      details: detailsIn(task.answers, reply.label.details),
    },
  });
}

async function applyAnswer(
  context: WorkContext,
  { repository, sink }: HandlerBatch,
  task: TaskRow,
  nudge: boolean,
): Promise<void> {
  const built = await answerContext(context, task);
  const reply = agentReplyIn(task.answers);
  if (built === null || reply === null) return;
  const { workspaceId, correlationId } = context;
  const { basis } = built;
  const { mode, ...ids } = basis;
  const author = await authorOf(context, task);
  // A person's own text is theirs to judge.
  const failures = author.person ? [] : agentReplyFailures(reply, built.context);
  const written = {
    answer: draftAnswerOf(reply),
    failures,
    writer: author.person ? PERSON_WRITER : AGENT_WRITER,
    promptVersion: author.person ? PERSON_EDIT : AGENT_TEXT,
  };
  if (task.rewrite !== null) {
    await landRewrite({ repository, sink }, task, { ...built, written });
    return;
  }
  if (nudge) {
    const { messageId, threadId, contactId } = basis;
    // They wrote, or somebody wrote to them, while the agent worked.
    if (!(await stillQuiet(context.runtime.db, workspaceId, { messageId, threadId, contactId })))
      return;
    writeRun(repository, sink, {
      ...{ existing: null, basis, context: built.context, written, nudge },
      ...{ cause: "nudge", requestedBy: author.userId, instruction: null },
    });
    return;
  }
  await landReply(
    ({ messageId }) =>
      Promise.resolve(
        // An earlier reply that is still owed an answer is not what this text answers.
        messageId !== basis.messageId
          ? null
          : { context: built.context, written, requestedBy: author.userId },
      ),
    repository,
    sink,
    { ...ids, reply: mode, workspaceId, correlationId },
  );
}

export async function applyResult(
  context: WorkContext,
  batch: HandlerBatch,
  task: TaskRow,
): Promise<void> {
  if (task.messageId === null || task.status !== "done") return;
  const key = await typeKeyOf(context, task);
  if (key === READ_REPLY) {
    await applyLabel(context, task);
    await applyPromises(context, batch, task);
  }
  if (key === ANSWER_REPLY || key === NUDGE_QUIET)
    await applyAnswer(context, batch, task, key === NUDGE_QUIET);
}
