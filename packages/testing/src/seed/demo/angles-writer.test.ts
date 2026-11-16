// T-051: the demo's angles, one ready angle for each person at a company fit
// scoring accepted, citing that company's stored evidence and the offer's
// value prop, rewritten (never doubled) when the seed runs again.
import { FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { angles, createDatabase, evidence } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { demoResearchRunId } from "./research-writer.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo angles", () => {
  it("T-051 seeds a ready angle for every person at an accepted company, once, citing stored evidence", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const rows = await workspace.select(angles);
    const { companies, contacts } = result.data;
    const accepted = contacts.filter(
      (contact) =>
        (companies.find((company) => company.id === contact.companyId)?.fit ?? 0) >=
        FIT_THRESHOLD_DEFAULT,
    );
    expect(rows).toHaveLength(accepted.length);
    const index = companies.findIndex((company) => company.name === "Northwind Studio");
    const northwind = companies[index];
    const daniel = contacts.find((contact) => contact.companyId === northwind?.id);
    const angle = rows.find((row) => row.contactId === daniel?.id);
    expect(angle).toMatchObject({
      status: "ready",
      runId: demoResearchRunId(index),
      subject: "Payment reminders at Northwind Studio",
    });
    expect(angle?.body).toMatch(/^Hi \w+,\n\nI saw Northwind Studio mention “monthly retainers/);
    const stored = await workspace.select(evidence);
    for (const row of rows)
      for (const claim of row.claims.filter((each) => each.about === "prospect"))
        for (const source of claim.sources)
          expect(
            stored.some(
              (item) =>
                `${item.companyId}/research/${String(item.run)}/evidence/${String(item.rank)}` ===
                  source.id && item.snippet.includes(source.quote),
            ),
          ).toBe(true);
  });
});
