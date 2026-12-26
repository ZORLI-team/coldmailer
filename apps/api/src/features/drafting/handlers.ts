/**
 * Drafting's event handlers (F-029), registered in
 * `src/events/handlers/index.ts`:
 *
 * - `drafting.reply_drafted` on `triage.completed`: drafts the reply the
 *   intent asks for (or discards or restores a waiting draft);
 * - `drafting.drafts_outdated` on `message.stored`: a new message from the
 *   prospect moves the thread's waiting drafts back to drafting.
 *
 * Idempotent: rows and events commit with the processed mark, and a message
 * that already has its draft for the same intent is left alone.
 *
 * The text is an agent's (CR-185): a task is added here, and the draft lands
 * when it is done. With that task type switched off, a person writes it.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { ANSWER_REPLY } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { eq, messages } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { agentsDo } from "../tasks/replies/setting.ts";
import { arrivedAt, landReply, outdateDrafts, type ReplyWriter } from "./draft.ts";
import type { BatchSink } from "./store.ts";

export const DRAFTING_HANDLERS = Object.freeze({
  drafted: "drafting.reply_drafted",
  outdated: "drafting.drafts_outdated",
});

const triagedPayload = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
  intent: z.string().min(1),
  reply: z.enum(["full", "short", "none"]),
});

const storedPayload = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  direction: z.enum(["inbound", "outbound"]),
  bounce: z.boolean(),
});

/** The handler's batch as drafting writes to it. */
export function sinkOf(context: HandlerContext): BatchSink {
  return {
    add: (query) => {
      context.add(query);
    },
    emit: (type, subject, payload) => {
      context.emit(context.followUp(type, { subject, payload }));
    },
  };
}

function workspaceOf(event: EventEnvelope) {
  return parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
}

/** Leaves the text to the workspace's agents (CR-185): it lands when their task is done. */
const askAgent =
  (event: EventEnvelope, context: HandlerContext): ReplyWriter =>
  async (reply) => {
    const [{ askToAnswer }, { taskContextOf }, { replyTrigger }, { answerWaitsFor, runRules }] =
      await Promise.all([
        import("../tasks/replies/list.ts"),
        import("../tasks/replies/handlers.ts"),
        import("../tasks/rules/triggers.ts"),
        import("../tasks/rules/run.ts"),
      ]);
    const work = await taskContextOf(event, context);
    // What a rule adds for this reply, such as a demo, is done before the answer.
    const ran = await runRules(work, await replyTrigger(work, reply));
    await askToAnswer(work, reply, { waitsFor: await answerWaitsFor(work, ran, reply.mailboxId) });
    return null;
  };

export function drafter(): EventHandler {
  return Object.freeze({
    name: DRAFTING_HANDLERS.drafted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(triagedPayload, event.payload, {
        source: "triage.completed payload",
      });
      const workspaceId = workspaceOf(event);
      const triaged = { ...payload, workspaceId, correlationId: event.correlationId };
      const write = (await agentsDo(context.repository, ANSWER_REPLY))
        ? askAgent(event, context)
        : null;
      await landReply(write, context.repository, sinkOf(context), triaged);
    },
  } satisfies EventHandler);
}

export function outdater(): EventHandler {
  return Object.freeze({
    name: DRAFTING_HANDLERS.outdated,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(storedPayload, event.payload, {
        source: "message.stored payload",
      });
      if (payload.direction !== "inbound" || payload.bounce) return;
      const [row] = await context.repository.select(messages, {
        where: eq(messages.id, payload.messageId),
        limit: 1,
      });
      if (row === undefined) return;
      const count = await outdateDrafts(context.repository, sinkOf(context), {
        id: payload.messageId,
        threadId: payload.threadId,
        at: arrivedAt(row),
        now: context.now(),
      });
      if (count > 0) context.logger.info("drafting.outdated", { drafts: count });
    },
  } satisfies EventHandler);
}
