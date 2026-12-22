/**
 * What triage asks of prospects (docs/REFERENCE.md, Triage; CR-139), on
 * `triage.completed`:
 *
 * - `close_contact` (not interested): the contact's status becomes
 *   `closed`, and the enrolment guard refuses them from then on;
 * - `create_referral`: the person the reply named, when it gave their
 *   address, is added at the same company as a new contact, with an
 *   unchecked address (checked like any other before it is enrolled),
 *   its source `referral` naming who suggested them;
 * - `follow_up` (not now, with a day): the thread is scheduled in
 *   `follow_ups`, and the owner is told on the day (`./follow-ups.ts`).
 *
 * Idempotent: a closed contact stays closed, a referred address already
 * known is left as it is, and a thread's follow-up is replaced.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { contactEmails, contacts, eq, followUps, triageResults, type ScopedQuery } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isSuppressed } from "../../suppression/index.ts";
import { emailRowOf } from "../store.ts";
import { followUpAt } from "./follow-ups.ts";

export const REFERRAL_ACTOR = "triage";

const payloadSchema = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
  actions: z.array(z.string()),
  followUpOn: z.iso.date().nullable(),
});
type Payload = z.infer<typeof payloadSchema>;

export interface OutcomeDeps {
  runtime(): Promise<EventRuntime>;
}

const NO_CHECKS = {
  syntax: true,
  mx: "skipped",
  pattern: "none",
  freeMail: false,
  verifier: null,
} as const;

function close(context: HandlerContext, contactId: Id<"ct">): ScopedQuery<unknown> {
  return context.repository.update(contacts, { status: "closed" }, eq(contacts.id, contactId));
}

async function referral(
  context: HandlerContext,
  runtime: EventRuntime,
  payload: Payload,
): Promise<ScopedQuery<unknown>[]> {
  const { repository } = context;
  if (payload.companyId === null) return [];
  const [row] = await repository.select(triageResults, {
    where: eq(triageResults.messageId, payload.messageId),
    limit: 1,
  });
  const referred = row?.details?.referral ?? null;
  const address = referred?.email?.trim().toLowerCase() ?? "";
  const at = address.lastIndexOf("@");
  if (at < 1 || at === address.length - 1) return [];
  if ((await emailRowOf(repository, address)) !== null) return [];
  if (await isSuppressed(runtime.db, address)) return [];
  const contactId = runtime.newId("ct");
  const name = referred?.name?.trim() || null;
  const now = context.now();
  return [
    repository.insert(contacts, {
      id: contactId,
      companyId: payload.companyId,
      email: address,
      name,
      firstName: name === null ? null : (name.split(/\s+/)[0] ?? null),
      title: null,
      timeZone: null,
      status: "new",
      importId: null,
      addedBy: REFERRAL_ACTOR,
    }),
    repository.insert(contactEmails, {
      address,
      contactId,
      companyId: payload.companyId,
      domain: address.slice(at + 1),
      source: "referral",
      // Who suggested them: the contact who replied, else the reply itself.
      sourceDetail: payload.contactId ?? payload.messageId,
      pattern: null,
      status: "unchecked",
      reason: "referred",
      checks: NO_CHECKS,
      foundAt: now,
      // Never checked: the address is checked before anyone enrols them.
      checkedAt: 0,
      runId: null,
    }),
  ];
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
      if (!actions.includes("create_referral") && !actions.includes("follow_up")) return;
      const runtime = await deps.runtime();
      if (actions.includes("create_referral"))
        for (const query of await referral(context, runtime, payload)) context.add(query);
      if (actions.includes("follow_up") && payload.followUpOn !== null) {
        const instance = runtime.db.forInstance();
        await runtime.db.batch([
          instance.delete(followUps, eq(followUps.threadId, payload.threadId)),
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
      }
    },
  } satisfies EventHandler);
}
