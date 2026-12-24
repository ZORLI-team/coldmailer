/**
 * Account memory's event handlers (CR-124), registered in
 * `src/events/handlers/index.ts`: on `thread.matched`, the message adds what
 * it tells to its company's account (`link.ts`), never keeping our own
 * team's names as introductions (CR-130, `teammates.ts`); on `research.completed`,
 * introductions by name only that a contact research found now matches are
 * linked (CR-128); and, after the linker on `thread.matched`, a message we
 * sent is read by the workspace's model for commitments the rules missed,
 * kept as suggestions for a person (CR-131, `suggest-message.ts`).
 * Idempotent: every write commits with the processed mark, and inserts
 * skip what already exists.
 */
import { BILLING_COMMITMENT_SUGGESTION_CREDITS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { READ_REPLY } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { coordinatorOverrides } from "../../objects/mailbox-coordinator/overrides.ts";
import { BILLING_ERRORS, workerBilling } from "../../platform/billing/index.ts";
import type { ModelRunner } from "../models/index.ts";
import { agentsDo } from "../tasks/replies/setting.ts";
import type { BlobReader } from "../triage/read.ts";
import { linkPendingIntroductions } from "./introductions.ts";
import { linkMessage } from "./link.ts";
import { suggestCommitments, type SuggestInput } from "./suggest.ts";
import { suggestFromMessage } from "./suggest-message.ts";
import { teamNamesOf } from "./teammates.ts";

export const ACCOUNT_HANDLERS = Object.freeze({
  linked: "accounts.message_linked",
  introductions: "accounts.introductions_linked",
  suggested: "accounts.commitments_suggested",
});

const matchedPayload = z.object({ threadId: idSchema("thr"), messageId: idSchema("msg") });
const researchedPayload = z.object({ companyId: idSchema("co") });

async function blobs(): Promise<BlobReader> {
  return (await workerEnv()).BLOBS;
}

/** The model runner as the Worker builds it for this event, as drafting's is. */
async function runnerFor(context: HandlerContext): Promise<ModelRunner> {
  // Loaded on first use: the model layer imports the event runtime, which
  // imports the handler registry, so a static import would be circular.
  const { createModelRunner, modelsContextFor } = await import("../models/index.ts");
  const env = await workerEnv();
  const overrides = coordinatorOverrides();
  const now = overrides.now;
  return createModelRunner(
    modelsContextFor(
      { ...env, MASTER_KEY: overrides.masterKey ?? env.MASTER_KEY },
      { logger: context.logger, ...(now === undefined ? {} : { now }) },
    ),
  );
}

export function accountLinker(): EventHandler {
  return Object.freeze({
    name: ACCOUNT_HANDLERS.linked,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const ids = parseWith(matchedPayload, event.payload, { source: "thread.matched payload" });
      const workspaceId = event.workspaceId;
      const team =
        workspaceId === null ? undefined : () => teamNamesOf(workspaceId, context.logger);
      await linkMessage(
        {
          repository: context.repository,
          add: (query) => {
            context.add(query);
          },
          ...(team === undefined ? {} : { team }),
        },
        await blobs(),
        ids,
      );
    },
  } satisfies EventHandler);
}

/** On `research.completed`: the contacts research found may be people someone named. */
export function introductionLinker(): EventHandler {
  return Object.freeze({
    name: ACCOUNT_HANDLERS.introductions,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { companyId } = parseWith(researchedPayload, event.payload, {
        source: "research.completed payload",
      });
      for (const query of await linkPendingIntroductions(context.repository, [companyId]))
        context.add(query);
    },
  } satisfies EventHandler);
}

/**
 * On `thread.matched`, after `accountLinker`: a message we sent is read by
 * the workspace's model for commitments the rules missed (CR-131), charged
 * BILLING_COMMITMENT_SUGGESTION_CREDITS in hosted mode. Without credits or
 * a model nothing is suggested, and the skip is logged.
 */
export function commitmentSuggester(): EventHandler {
  return Object.freeze({
    name: ACCOUNT_HANDLERS.suggested,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const ids = parseWith(matchedPayload, event.payload, { source: "thread.matched payload" });
      const workspaceId = parseWith(idSchema("ws"), event.workspaceId, {
        source: "event workspace",
      });
      // An agent names our promises when it reads the next reply (CR-186).
      if (await agentsDo(context.repository, READ_REPLY)) return;
      const ask = async (input: SuggestInput) => {
        const call = { workspaceId, correlationId: event.correlationId };
        const work = {
          key: `suggest:${ids.messageId}`,
          credits: BILLING_COMMITMENT_SUGGESTION_CREDITS,
          description: "Commitments read from a sent email",
        };
        try {
          return await workerBilling().charge(workspaceId, work, async (charge) =>
            suggestCommitments(charge.runner(await runnerFor(context)), call, input),
          );
        } catch (error) {
          if (!isAppError(error) || error.code !== BILLING_ERRORS.insufficientCredits.code)
            throw error;
          return { kind: "no_credits" as const };
        }
      };
      await suggestFromMessage(
        { blobs: await blobs(), logger: context.logger, ask },
        context.repository,
        (query) => {
          context.add(query);
        },
        ids,
      );
    },
  } satisfies EventHandler);
}
