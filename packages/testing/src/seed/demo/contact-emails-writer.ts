/**
 * The demo's checked addresses (T-050): each person of the running example
 * has the address the import brought, checked by contact finding when its
 * company was researched: well formed, its domain takes mail, imported by a
 * person, so valid. Addresses at a domain where enough of the example's
 * people follow the same pattern (`first`) match it; the rest follow it on
 * too few to say. Rewritten on every seed; no DNS is asked.
 */
import { CONTACT_PATTERN_MIN_EXAMPLES } from "@ce/core/constants";
import { contactEmails, inArray } from "@ce/db";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

/** Rows per insert, so no statement binds more values than D1 allows (D1_BOUND_PARAMETERS_MAX). */
const ROWS_PER_INSERT = 5;

const domainOf = (address: string) => address.slice(address.lastIndexOf("@") + 1);

export const contactEmailsWriter: DemoWriter = {
  name: "contact_emails",
  write(context: DemoWriteContext) {
    const { db, workspaceId, data, now } = context;
    const workspace = db.forWorkspace(workspaceId);
    const perDomain = new Map<string, number>();
    for (const contact of data.contacts) {
      const domain = domainOf(contact.email.toLowerCase());
      perDomain.set(domain, (perDomain.get(domain) ?? 0) + 1);
    }
    const rows = data.contacts.map((contact) => {
      const address = contact.email.toLowerCase();
      const domain = domainOf(address);
      const backed = (perDomain.get(domain) ?? 0) >= CONTACT_PATTERN_MIN_EXAMPLES;
      return {
        address,
        contactId: contact.id,
        companyId: contact.companyId,
        domain,
        source: "import" as const,
        sourceDetail: null,
        pattern: "first",
        status: "valid" as const,
        reason: "imported",
        checks: {
          syntax: true,
          mx: "found" as const,
          pattern: backed ? ("match" as const) : ("weak" as const),
          freeMail: false,
          verifier: null,
        },
        foundAt: now,
        checkedAt: now,
        runId: null,
      };
    });
    context.uow.add(
      workspace.delete(
        contactEmails,
        inArray(
          contactEmails.address,
          rows.map((row) => row.address),
        ),
      ),
    );
    for (let at = 0; at < rows.length; at += ROWS_PER_INSERT)
      context.uow.add(workspace.insert(contactEmails, rows.slice(at, at + ROWS_PER_INSERT)));
    return rows.length;
  },
};
