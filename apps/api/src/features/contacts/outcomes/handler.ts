/**
 * What triage asks of prospects (docs/REFERENCE.md, Triage; CR-139), on
 * `triage.completed`:
 *
 * - `close_contact` (not interested): the contact's status becomes
 *   `closed`, and the enrolment guard refuses them from then on;
 * - `create_referral`: the person the reply named is saved at the same
 *   company, with or without an address (`./referral.ts`, CR-191);
 * - `follow_up` (not now): the thread is scheduled in `follow_ups`, and the
 *   owner is told on the day (`./follow-ups.ts`). A later reply that means
 *   something else ends it (CR-191).
 *
 * Idempotent: a closed contact stays closed, a referred person already
 * known is left as they are, and a thread's follow-up is replaced.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { and, contacts, eq, followUps, ne, or, type ScopedQuery } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { followUpAt } from "./follow-ups.ts";
import { savedReferral } from "./referral.ts";

const payloadSchema = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
  intent: z.string(),
  actions: z.array(z.string()),
  followUpOn: z.iso.date().nullable(),
});

/** Replies nobody wrote: they say nothing about when to write again. */
const SAYS_NOTHING = new Set(["auto_reply", "out_of_office", "bounce"]);

export interface OutcomeDeps {
  runtime(): Promise<EventRuntime>;
}

function close(context: HandlerContext, contactId: Id<"ct">): ScopedQuery<unknown> {
  return context.repository.update(contacts, { status: "closed" }, eq(contacts.id, contactId));
}

/** The Worker's runtime; loaded on first use, since the runtime imports the handler registry. */
const workerDeps: OutcomeDeps = {
  async runtime() {
    const env = await workerEnv();
    const { createEventRuntime } = await import("../../../events/runtime.ts");
    return createEventRuntime(env);
  },
};

export function triageOutcomes(deps: OutcomeDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: "contacts.triage_outcomes",
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(payloadSchema, event.payload, {
        source: "triage.completed payload",
      });
      const { actions } = payload;
      if (actions.includes("close_contact") && payload.contactId !== null)
        context.add(close(context, payload.contactId));
      if (SAYS_NOTHING.has(payload.intent)) return;
      if (actions.includes("create_referral"))
        for (const query of await savedReferral(context, deps, payload)) context.add(query);
      const { db } = await deps.runtime();
      const instance = db.forInstance();
      const inThread = eq(followUps.threadId, payload.threadId);
      if (!actions.includes("follow_up") || payload.followUpOn === null) {
        // Another label of the reply we already answered leaves the wait for their next word (CR-196).
        const over = or(eq(followUps.kind, "not_now"), ne(followUps.messageId, payload.messageId));
        await db.batch([instance.delete(followUps, and(inThread, over))]);
        return;
      }
      await db.batch([
        instance.delete(followUps, inThread),
        instance.insert(followUps, {
          threadId: payload.threadId,
          threadWorkspaceId: event.workspaceId ?? "",
          mailboxId: payload.mailboxId,
          messageId: payload.messageId,
          contactId: payload.contactId,
          dueOn: payload.followUpOn,
          dueAt: followUpAt(payload.followUpOn),
        }),
      ]);
    },
  } satisfies EventHandler);
}
