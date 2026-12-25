// T-054: the demo's results: three weeks of the demo campaign counted per
// day for every campaign and for the campaign itself, consistent across
// groups (the angles, steps and mailboxes each add up to the totals), and
// the example's five threads as its replied enrolments, so the results
// open real threads. Rewritten (never doubled) when the seed runs again.
import { createDatabase, resultCounts, resultEnrollments, resultSends } from "@ce/db";
import { describe, expect, it } from "vitest";
// The seed first, as the script loads it (the writers import each other).
import { seedDemoDatabase } from "./seed.ts";
import { demoCampaignId } from "./campaigns-writer.ts";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { DEMO_ANGLES } from "./results-writer.ts";

const NOW = Date.UTC(2026, 10, 17, 15);
const now = () => NOW;

describe("the demo results", () => {
  it("T-054 seeds consistent counters for the demo campaign and its five replied threads, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    const counts = await workspace.select(resultCounts);
    const sum = (
      campaign: string,
      dimension: string,
      field: "sent" | "contacted" | "replied" | "positive" | "bounced",
    ) =>
      counts
        .filter((row) => row.campaign === campaign && row.dimension === dimension)
        .reduce((total, row) => total + row[field], 0);
    for (const campaign of ["*", demoCampaignId()]) {
      const sent = sum(campaign, "total", "sent");
      expect(sent).toBeGreaterThan(200);
      expect(sum(campaign, "total", "replied")).toBeGreaterThan(0);
      for (const dimension of ["persona", "angle", "why_now", "subject", "step", "mailbox"])
        for (const field of ["sent", "contacted", "replied", "positive", "bounced"] as const)
          expect(sum(campaign, dimension, field)).toBe(sum(campaign, "total", field));
    }
    expect(
      new Set(counts.filter((row) => row.dimension === "angle").map((row) => row.label)),
    ).toEqual(new Set(DEMO_ANGLES));
    expect(counts.filter((row) => row.dimension === "domain")).toMatchObject([
      { campaign: "*", day: "2026-11-17", key: "example.com" },
    ]);
    const enrollments = await workspace.select(resultEnrollments);
    expect(enrollments.map((row) => row.threadId).sort()).toEqual(
      result.data.threads.map((thread) => thread.id).sort(),
    );
    expect(enrollments.filter((row) => row.positive)).toHaveLength(1);
    expect(await workspace.select(resultSends)).toHaveLength(result.data.threads.length);
  });

  it("CR-137 the replied threads stay inside the results' default period whenever the seed runs", async () => {
    const later = Date.UTC(2027, 5, 1, 9);
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now: () => later });
    const result = await seedDemoDatabase(db, { now: () => later });
    const enrollments = await db.forWorkspace(result.workspaceId).select(resultEnrollments);
    const replied = enrollments.filter((row) => row.replied);
    expect(replied.length).toBeGreaterThan(0);
    for (const row of replied) {
      expect(row.repliedAt ?? 0).toBeLessThan(later);
      expect(row.repliedAt ?? 0).toBeGreaterThan(later - 21 * 24 * 60 * 60 * 1000);
    }
  });
});
