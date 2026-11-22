// T-050: the demo's checked addresses, one per person of the running
// example, with where each came from and when it was checked, rewritten
// (never doubled) when the seed runs again.
import { contactEmails, createDatabase } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo checked addresses", () => {
  it("T-050 seeds a checked address with its source for every demo person, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const rows = await db.forWorkspace(result.workspaceId).select(contactEmails);
    expect(rows).toHaveLength(result.data.contacts.length);
    const priya = result.data.contacts.find((contact) => contact.name === "Priya Raman");
    expect(rows.find((row) => row.contactId === priya?.id)).toMatchObject({
      address: "priya@copperleafdigital.example",
      companyId: priya?.companyId,
      source: "import",
      status: "valid",
      reason: "imported",
      pattern: "first",
      checks: { syntax: true, mx: "found", pattern: "match", freeMail: false },
      checkedAt: NOW,
    });
    // One person at the domain: too few to back the pattern.
    expect(rows.find((row) => row.address === "owen@kilnandco.example")?.checks.pattern).toBe(
      "weak",
    );
  });
});
