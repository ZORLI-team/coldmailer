// T-052: the demo's review queue and calibration. The people the demo
// sequence enrolled were approved, so the rest wait for review; the demo
// persona's calibration has its sample, five marks and the change they
// suggest. Rewritten (never doubled) when the seed runs again.
import {
  angleReviews,
  calibrationMarks,
  calibrations,
  createDatabase,
  personaProposals,
} from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { DEMO_ENROLLMENTS } from "./sequences-data.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo review queue", () => {
  it("T-052 seeds the approvals, and the calibration with its marks and suggestion, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const reviews = await workspace.select(angleReviews);
    expect(reviews).toHaveLength(DEMO_ENROLLMENTS.length);
    expect(reviews.every((row) => row.decision === "approved")).toBe(true);
    expect(reviews.filter((row) => row.edited)).toHaveLength(1);
    const [calibration] = await workspace.select(calibrations);
    expect(calibration?.companyIds).toEqual(result.data.companies.map((company) => company.id));
    const marks = await workspace.select(calibrationMarks);
    expect(marks).toHaveLength(5);
    const lumen = result.data.companies.find((company) => company.name === "Lumen Works");
    expect(marks.find((row) => row.companyId === lumen?.id)?.mark).toBe("not_fit");
    expect(await workspace.select(personaProposals)).toEqual([
      expect.objectContaining({
        key: "add_negative:web design",
        change: { kind: "add_negative", value: "Web design" },
        status: "open",
      }),
    ]);
  });
});
