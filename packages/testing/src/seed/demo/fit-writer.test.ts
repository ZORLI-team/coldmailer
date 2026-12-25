// T-049: the demo's fit scores, one per agency for the demo persona, from
// the example's scores against the persona's threshold, rewritten (never
// doubled) when the seed runs again.
import { FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { createDatabase, fitScores } from "@ce/db";
import { describe, expect, it } from "vitest";
import { demoFitReason } from "./fit-writer.ts";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { demoResearchRunId } from "./research-writer.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo fit scores", () => {
  it("T-049 seeds a fit score with its reason for every demo company, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const rows = await db.forWorkspace(result.workspaceId).select(fitScores);
    expect(rows).toHaveLength(result.data.companies.length);
    const index = result.data.companies.findIndex((company) => company.name === "Northwind Studio");
    const northwind = result.data.companies[index];
    if (northwind === undefined) throw new Error("no Northwind in the demo");
    expect(rows.find((row) => row.companyId === northwind.id)).toMatchObject({
      status: "accepted",
      source: "answers",
      score: northwind.fit,
      threshold: FIT_THRESHOLD_DEFAULT,
      runId: demoResearchRunId(index),
      personaId: result.data.persona.id,
      reason: demoFitReason(northwind.summary),
    });
    expect(demoFitReason("One. Two.")).toBe("One.");
  });
});
