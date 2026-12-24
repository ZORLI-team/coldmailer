/**
 * The short reply that goes out first when an answer takes long (CR-185):
 * the workspace's own words, written once in its settings, so no AI is
 * needed. It is a draft of its own that a person approves like any other,
 * and the task to answer goes on. It is made once for a message, and given
 * up when the answer itself is there or the prospect writes again.
 */
import { newId, type Id } from "@ce/core/ids";
import { ANSWER_REPLY, isUnfinished } from "@ce/core/tasks";
import { draftVersions, drafts, eq, type ScopedRepository } from "@ce/db";
import { emitCreated } from "../../drafting/events.ts";
import { newerTakesOver } from "../../drafting/owed.ts";
import { PERSON_WRITER } from "../../approval/store.ts";
import type { TaskRow } from "../context.ts";
import type { HandlerBatch } from "./apply.ts";
import { basisOf, typeKeyOf, type WorkContext } from "./material.ts";
import { agentWorkOf } from "./setting.ts";

/** `prompt_version` of a holding reply: a person's text that no model saw. */
const HOLDING_REPLY = "holding_reply";
const FIRST_VERSION = 1;

/** Puts the workspace's holding reply up for approval when the late task is an answer. */
export async function holdReply(
  context: WorkContext,
  { repository, sink }: HandlerBatch,
  task: TaskRow,
): Promise<void> {
  if (task.messageId === null || !isUnfinished(task.status)) return;
  if ((await typeKeyOf(context, task)) !== ANSWER_REPLY) return;
  const { holdingReply } = await agentWorkOf(repository);
  if (holdingReply === null) return;
  const [[made], basis] = await Promise.all([
    repository.select(drafts, { where: eq(drafts.messageId, task.messageId), limit: 1 }),
    basisOf(context, task),
  ]);
  if (made !== undefined || basis === null) return;
  if (await newerTakesOver(repository, basis.threadId, basis.basisAt)) return;
  const { mode, ...ids } = basis;
  const id = newId("drf");
  const status = "needs_approval";
  sink.add(
    repository.insert(drafts, {
      id,
      ...ids,
      replyMode: mode,
      status,
      statusReason: null,
      version: FIRST_VERSION,
      failedChecks: [],
      outdatedAt: null,
      isHolding: true,
    }),
  );
  sink.add(
    repository.insert(draftVersions, {
      draftId: id,
      version: FIRST_VERSION,
      attempt: 1,
      status: "passed",
      body: holdingReply,
      details: {
        language: null,
        nextStep: "",
        questions: [],
        claims: [],
        unanswerable: [],
        sources: {},
      },
      failedChecks: [],
      trims: [],
      instruction: null,
      provider: PERSON_WRITER,
      model: PERSON_WRITER,
      promptVersion: HOLDING_REPLY,
      requestedBy: task.createdBy,
    }),
  );
  emitCreated(
    sink,
    { id, ...basis },
    { version: FIRST_VERSION, status, reason: null, cause: "holding", failedChecks: [] },
  );
}

/** Whether our message `idempotencyKey` was sent by was a holding reply: the answer is still owed. */
export async function isHoldingReply(
  repository: ScopedRepository,
  idempotencyKey: string | null,
): Promise<boolean> {
  // A reply is sent under `<draft id>:<version>` (`approval/send-reply.ts`).
  const draftId = idempotencyKey?.split(":")[0] as Id<"drf"> | undefined;
  if (draftId === undefined) return false;
  const [draft] = await repository.select(drafts, { where: eq(drafts.id, draftId), limit: 1 });
  return draft?.isHolding === true;
}
