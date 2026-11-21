// T-048: the demo's research, one finished run per agency with its brief and
// the quotes the example saved, best first, rewritten (never doubled) when
// the seed runs again.
import { createHash } from "node:crypto";
import { createDatabase, evidence, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { demoPageHtml, demoResearchRunId } from "./research-writer.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo research", () => {
  it("T-048 seeds a researched brief and its evidence for every demo company, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const briefs = await workspace.select(researchBriefs);
    expect(briefs).toHaveLength(result.data.companies.length);
    const northwind = result.data.companies.find((company) => company.name === "Northwind Studio");
    if (northwind === undefined) throw new Error("no Northwind in the demo");
    const index = result.data.companies.indexOf(northwind);
    expect(briefs.find((row) => row.companyId === northwind.id)).toMatchObject({
      status: "completed",
      run: 1,
      savedRun: 1,
      runId: demoResearchRunId(index),
      personaId: result.data.persona.id,
      personaVersion: result.data.persona.version,
      brief: northwind.summary,
      needsReview: false,
      facts: { teamSize: "About 60", hiring: ["Billing Coordinator"] },
    });
    const kept = (await workspace.select(evidence)).filter((row) => row.companyId === northwind.id);
    expect(kept.map((row) => [row.rank, row.snippet, row.pageTitle])).toEqual(
      northwind.evidence.map((item, at) => [at + 1, item.quote, item.pageTitle]),
    );
    const [first] = northwind.evidence;
    if (first === undefined) throw new Error("no evidence");
    expect(kept[0]?.pageHash).toBe(createHash("sha256").update(demoPageHtml(first)).digest("hex"));
    expect(demoPageHtml(first)).toContain(first.quote);
  });
});
