/**
 * Drafting's event handlers (F-029), registered in
 * `src/events/handlers/index.ts`:
 *
 * - `drafting.reply_drafted` on `triage.completed`: drafts the reply the
 *   intent asks for (or discards or restores a waiting draft);
 * - `drafting.drafts_outdated` on `message.stored`: a new message from the
 *   prospect moves the thread's waiting drafts back to drafting.
 *
 * Idempotent: rows and events commit with the processed mark, a message
 * that already has its draft for the same intent is left alone, and a
 * version number is unique per draft. A retryable model failure retries
 * the event; a permanent one lands the draft as Needs your input.
 *
 * In hosted mode (F-050, AC-F050-1) credits are held before drafting and
 * settled at the Workers AI tokens it used; without enough credits the draft
 * lands as Needs your input with the spend cap reason, as when the
 * workspace's AI spend cap is reached, and no model is asked.
 *
 * Where the workspace's agents answer replies (CR-185), a task is added in
 * place of the model's draft, and nothing is charged.
 */
import { BILLING_DRAFT_CREDITS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { ANSWER_REPLY } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { eq, messages } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import {
  BILLING_ERRORS,
  creditsRefusedRunner,
  workerBilling,
} from "../../platform/billing/index.ts";
import type { ModelRunner } from "../models/index.ts";
import { agentsDo } from "../tasks/replies/setting.ts";
import {
  arrivedAt,
  draftReply,
  landReply,
  outdateDrafts,
  type DraftingDeps,
  type ReplyWriter,
} from "./draft.ts";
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

/** What drafting runs with in the Worker: the model layer and R2. */
async function depsFor(
  context: HandlerContext,
  wrap: (runner: ModelRunner) => ModelRunner,
): Promise<DraftingDeps> {
  // Loaded on first use: the model layer imports the event runtime, which
  // imports the handler registry, so a static import would be circular.
  const { createModelRunner, modelsContextFor } = await import("../models/index.ts");
  const env = await workerEnv();
  const overrides = coordinatorOverrides();
  const now = overrides.now;
  const models = modelsContextFor(
    { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
    { logger: context.logger, ...(now === undefined ? {} : { now }) },
  );
  return { runner: wrap(createModelRunner(models)), blobs: env.BLOBS, logger: context.logger };
}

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
    await askToAnswer(work, reply, { waitsFor: answerWaitsFor(ran) });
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
      if (await agentsDo(context.repository, ANSWER_REPLY)) {
        await landReply(askAgent(event, context), context.repository, sinkOf(context), triaged);
        return;
      }
      const draft = (wrap: (runner: ModelRunner) => ModelRunner) =>
        draftReply(() => depsFor(context, wrap), context.repository, sinkOf(context), triaged);
      const work = {
        key: `draft:${event.id}`,
        credits: BILLING_DRAFT_CREDITS,
        description: "Reply draft",
      };
      try {
        await workerBilling().charge(workspaceId, work, (charge) => draft(charge.runner));
      } catch (error) {
        if (!isAppError(error) || error.code !== BILLING_ERRORS.insufficientCredits.code)
          throw error;
        await draft(creditsRefusedRunner);
      }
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
