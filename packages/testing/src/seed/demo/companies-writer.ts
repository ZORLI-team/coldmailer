/**
 * The demo's companies and the people at them (T-047): the seven agencies
 * and ten people of the running example, as one CSV import ("agencies.csv")
 * by the workspace's owner would leave them: each company with its domain,
 * name and team size, each person with their address, name and title. The
 * threads, drafts and enrolments already name these ids. Rewritten on
 * every seed.
 */
import { createIdFactory, type Id } from "@ce/core/ids";
import { companies, contacts, eq, imports, inArray } from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

/** The demo import's id: the same on every run. */
export function demoImportId(): Id<"cor"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(4) })("cor");
}

/** What the two companies marked not a fit do (`review-writer.ts`). */
export const DEMO_WEB_DESIGN = "Web design";
const WEB_DESIGNERS: ReadonlySet<string> = new Set(["Lumen Works", "Fieldnote Design"]);

export const DEMO_IMPORT_FILE = "agencies.csv";
/** Rows per insert, so no statement binds more values than D1 allows. */
const ROWS_PER_INSERT = 5;

const firstNameOf = (name: string) => name.split(" ")[0] ?? null;
const teamSizeOf = (text: string) => {
  const match = /\d+/.exec(text);
  return match === null ? null : Number.parseInt(match[0], 10);
};

export const companiesWriter: DemoWriter = {
  name: "companies",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const importId = demoImportId();
    const owner = target.ownerId;
    const companyRows = data.companies.map((company) => ({
      id: company.id,
      name: company.name,
      domain: company.domain,
      employees: teamSizeOf(company.teamSize),
      industry: WEB_DESIGNERS.has(company.name) ? DEMO_WEB_DESIGN : null,
      location: null,
      status: "new",
      source: "csv" as const,
      importId,
      addedBy: owner,
    }));
    const contactRows = data.contacts.map((contact) => ({
      id: contact.id,
      companyId: contact.companyId,
      email: contact.email.toLowerCase(),
      name: contact.name,
      firstName: firstNameOf(contact.name),
      title: contact.title,
      timeZone: null,
      status: "new",
      importId,
      addedBy: owner,
    }));
    const queries = [
      workspace.delete(contacts, eq(contacts.importId, importId)),
      workspace.delete(
        contacts,
        inArray(
          contacts.email,
          contactRows.map((row) => row.email),
        ),
      ),
      workspace.delete(companies, eq(companies.importId, importId)),
      workspace.delete(
        companies,
        inArray(
          companies.domain,
          companyRows.map((row) => row.domain),
        ),
      ),
      workspace.delete(imports, eq(imports.id, importId)),
      workspace.insert(imports, {
        id: importId,
        source: "csv",
        fileName: DEMO_IMPORT_FILE,
        mapping: {
          company_name: "Company",
          domain: "Website",
          employees: "Team size",
          name: "Name",
          title: "Title",
          email: "Email",
        },
        rows: contactRows.length,
        companiesAdded: companyRows.length,
        contactsAdded: contactRows.length,
        skipped: [],
        importedBy: owner,
      }),
    ];
    for (let at = 0; at < companyRows.length; at += ROWS_PER_INSERT)
      queries.push(workspace.insert(companies, companyRows.slice(at, at + ROWS_PER_INSERT)));
    for (let at = 0; at < contactRows.length; at += ROWS_PER_INSERT)
      queries.push(workspace.insert(contacts, contactRows.slice(at, at + ROWS_PER_INSERT)));
    for (const query of queries) context.uow.add(query);
    // The import, each company and each person.
    return 1 + companyRows.length + contactRows.length;
  },
};
