/**
 * The CRM sync handler (AC-F048-4), registered in
 * `src/events/handlers/index.ts` for `triage.completed`: an interested
 * reply or a meeting request (docs/REFERENCE.md, triage intents) from a
 * known company is handed to each CRM the workspace turned on and holds a
 * key for, as its company, its contact (when the reply came from a
 * contact with an address) and a deal. Nothing else leaves: no message
 * text, subject or summary. With no CRM on, nothing is read or asked. The
 * adapters find before they create, so a retried event adds nothing twice;
 * a busy CRM retries the event, a refused key dead-letters it so a person
 * sees it.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { companies, contacts, eq } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { workerCrmAccounts, type CrmAccountsSource } from "./account.ts";
import { crmAdapterOf } from "./providers.ts";
import { CRM_PROVIDERS } from "./section.ts";
import type { InterestedReply } from "@ce/adapters/integrations/hubspot";

export const CRM_SYNC_HANDLER = "crm.sync_interested";
/** The intents a CRM hears of. */
export const CRM_SYNCED_INTENTS: readonly string[] = Object.freeze([
  "interested",
  "meeting_request",
]);

const triaged = z.object({
  intent: z.string(),
  contactId: idSchema("ct").nullable(),
  companyId: idSchema("co").nullable(),
});

/** The reply as a CRM is told of it; null when its company is not known. */
export async function interestedReplyOf(
  context: HandlerContext,
  ids: { contactId: string | null; companyId: string | null },
): Promise<InterestedReply | null> {
  const [contact] =
    ids.contactId === null
      ? []
      : await context.repository.select(contacts, { where: eq(contacts.id, ids.contactId) });
  const companyId = ids.companyId ?? contact?.companyId ?? null;
  if (companyId === null) return null;
  const [company] = await context.repository.select(companies, {
    where: eq(companies.id, companyId),
  });
  if (company === undefined) return null;
  const person =
    contact === undefined || contact.email === null || contact.companyId !== company.id
      ? null
      : {
          email: contact.email,
          name: contact.name,
          firstName: contact.firstName,
          title: contact.title,
        };
  return {
    company: { domain: company.domain, name: company.name },
    contact: person,
    dealName: `${company.name ?? company.domain}: interested reply`,
  };
}

export function crmSyncer(source: CrmAccountsSource = workerCrmAccounts): EventHandler {
  return Object.freeze({
    name: CRM_SYNC_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      if (event.workspaceId === null) return;
      const payload = parseWith(triaged, event.payload, { source: "triage.completed payload" });
      if (!CRM_SYNCED_INTENTS.includes(payload.intent)) return;
      const account = (await source(context.logger))(event.workspaceId);
      for (const provider of CRM_PROVIDERS) {
        const adapter = await crmAdapterOf(account, provider);
        if (adapter === null) continue;
        const reply = await interestedReplyOf(context, payload);
        if (reply === null) return;
        const result = await adapter.syncInterested(reply);
        context.logger.info("interested reply synced to the CRM", {
          provider,
          withContact: result.contactId !== null,
          dealCreated: result.dealCreated,
        });
      }
    },
  } satisfies EventHandler);
}
