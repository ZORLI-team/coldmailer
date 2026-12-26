/**
 * Account memory's event handlers (CR-124), registered in
 * `src/events/handlers/index.ts`: on `thread.matched`, the message adds what
 * it tells to its company's account (`link.ts`), never keeping our own
 * team's names as introductions (CR-130, `teammates.ts`); on `research.completed`,
 * introductions by name only that a contact research found now matches are
 * linked (CR-128). Idempotent: every write commits with the processed mark,
 * and inserts skip what already exists.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { z } from "zod";
import { workerEnv } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { suppressedAmong } from "../suppression/index.ts";
import type { BlobReader } from "../triage/read.ts";
import { linkPendingIntroductions } from "./introductions.ts";
import { linkMessage } from "./link.ts";
import { teamNamesOf } from "./teammates.ts";

export const ACCOUNT_HANDLERS = Object.freeze({
  linked: "accounts.message_linked",
  introductions: "accounts.introductions_linked",
});

const matchedPayload = z.object({ threadId: idSchema("thr"), messageId: idSchema("msg") });
const researchedPayload = z.object({ companyId: idSchema("co") });

async function blobs(): Promise<BlobReader> {
  return (await workerEnv()).BLOBS;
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
          deleted: async (addresses) =>
            await suppressedAmong(createEventRuntime(await workerEnv()).db, addresses, "deleted"),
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
