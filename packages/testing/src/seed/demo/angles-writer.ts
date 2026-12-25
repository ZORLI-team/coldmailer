/**
 * The demo's angles (T-051): one ready angle for each person of the running
 * example at a company fit scoring accepted, written from that company's
 * research run: the use case and pain, the built-in first email (the same
 * template as `apps/api/src/features/angles/template.ts`) with its slots
 * filled from the company's best quote and the offer's second value prop,
 * and the two numbered claims with the stored ids behind them. Rewritten
 * on every seed.
 */
import { FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { renderTemplate } from "@ce/core/templates";
import { angles, inArray } from "@ce/db";
import { DEMO_OFFER_VERSIONS } from "./offers-writer.ts";
import { demoResearchRunId } from "./research-writer.ts";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

/** Rows per insert, so no statement binds more values than D1 allows (D1_BOUND_PARAMETERS_MAX). */
const ROWS_PER_INSERT = 3;

export const DEMO_FIRST_EMAIL = {
  subject: "{{ai:subject}}",
  body: "Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:bridge}}\n\n{{ai:ask}}",
};

/** The value prop the demo angles cite: the offer's current version's second. */
const VALUE_PROP = 1;

export const anglesWriter: DemoWriter = {
  name: "angles",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const version = DEMO_OFFER_VERSIONS.length;
    const fact = DEMO_OFFER_VERSIONS[version - 1]?.valueProps[VALUE_PROP] ?? "";
    const rows = data.contacts.flatMap((contact) => {
      const index = data.companies.findIndex((company) => company.id === contact.companyId);
      const company = data.companies[index];
      const quote = company?.evidence[0]?.quote;
      if (company === undefined || quote === undefined || company.fit < FIT_THRESHOLD_DEFAULT)
        return [];
      const said = fact.charAt(0).toLowerCase() + fact.slice(1);
      const slots = {
        subject: `Payment reminders at ${company.name}`,
        opener: `I saw ${company.name} mention “${quote}” and thought of the invoices behind it.`,
        bridge: `If those reminders go out by hand, ${data.offer.name} sends them for you and ${said}.`,
        ask: "Worth a short look next week?",
      };
      const email = renderTemplate(DEMO_FIRST_EMAIL, {
        data: { first_name: contact.name.split(" ")[0] ?? contact.name },
        ai: slots,
      });
      return [
        {
          contactId: contact.id,
          companyId: company.id,
          runId: demoResearchRunId(index),
          personaId: data.persona.id,
          personaVersion: data.persona.version,
          offerId: data.offer.id,
          offerVersion: version,
          status: "ready" as const,
          reason: null,
          useCase: `Take payment reminders off ${company.name}'s list.`,
          pain: `Reminders are likely sent by hand today: ${company.summary}`,
          whyNow: "seen_in_their_work" as const,
          doubt: "Someone there may already send reminders with a tool we did not see.",
          template: DEMO_FIRST_EMAIL,
          slots,
          subject: email.subject,
          body: email.text,
          claims: [
            {
              text: quote,
              about: "prospect" as const,
              sources: [{ label: "E1", id: `${company.id}/research/1/evidence/1`, quote }],
            },
            {
              text: said,
              about: "product" as const,
              sources: [
                {
                  label: "F1",
                  id: `${data.offer.id}/v${String(version)}/value_prop/${String(VALUE_PROP + 1)}`,
                  quote: fact,
                },
              ],
            },
          ],
          failedChecks: [],
          attempts: 1,
          model: null,
          provider: null,
          promptVersion: null,
          writtenAt: now,
        },
      ];
    });
    context.uow.add(
      workspace.delete(
        angles,
        inArray(
          angles.contactId,
          data.contacts.map((contact) => contact.id),
        ),
      ),
    );
    for (let at = 0; at < rows.length; at += ROWS_PER_INSERT)
      context.uow.add(workspace.insert(angles, rows.slice(at, at + ROWS_PER_INSERT)));
    return rows.length;
  },
};
