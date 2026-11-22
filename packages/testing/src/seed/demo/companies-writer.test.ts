// T-047: the demo's seven agencies and ten people, as one CSV import by the
// owner, with the ids the threads and enrolments name, rewritten (never
// doubled) when the seed runs again.
import { companies, contacts, createDatabase, imports } from "@ce/db";
import { describe, expect, it } from "vitest";
import { DEMO_IMPORT_FILE, demoImportId } from "./companies-writer.ts";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo companies", () => {
  it("T-047 seeds the companies and people of the running example from one import, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    expect(result.notStoredYet).toEqual([]);
    const workspace = db.forWorkspace(result.workspaceId);
    const companyRows = await workspace.select(companies);
    expect(companyRows.map((row) => row.id).sort()).toEqual(
      result.data.companies.map((company) => company.id).sort(),
    );
    expect(companyRows.find((row) => row.name === "Copperleaf Digital")).toMatchObject({
      domain: "copperleafdigital.example",
      employees: 40,
      status: "new",
      importId: demoImportId(),
    });
    const people = await workspace.select(contacts);
    expect(people).toHaveLength(result.data.contacts.length);
    const priya = result.data.contacts.find((contact) => contact.name === "Priya Raman");
    expect(people.find((row) => row.id === priya?.id)).toMatchObject({
      companyId: priya?.companyId,
      email: "priya@copperleafdigital.example",
      firstName: "Priya",
      title: "Head of Finance",
    });
    for (const thread of result.data.threads)
      expect(people.find((row) => row.id === thread.contactId)?.companyId).toBe(thread.companyId);
    expect(await workspace.select(imports)).toMatchObject([
      { id: demoImportId(), fileName: DEMO_IMPORT_FILE, companiesAdded: 7, contactsAdded: 10 },
    ]);
  });
});
