// T-043: the demo's offer, InvoiceBot at version 2 with version 1 kept and
// the approved answer to Priya's question, rewritten (never doubled) when
// the seed runs again.
import { approvedAnswers, createDatabase, offers, offerVersions } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { DEMO_APPROVED_ANSWER } from "./offers-writer.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("the demo offer", () => {
  it("T-043 seeds InvoiceBot at version 2, version 1 kept, with its approved answer, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    expect(await workspace.select(offers)).toMatchObject([
      { id: result.data.offer.id, name: "InvoiceBot", version: 2, answersAdded: 1 },
    ]);
    const versions = await workspace.select(offerVersions);
    expect(versions.map((row) => [row.version, row.valueProps.length])).toEqual([
      [1, 1],
      [2, 3],
    ]);
    expect(versions[1]).toMatchObject({
      oneLiner: result.data.offer.summary,
      productUrl: result.data.offer.productUrl,
      pricingPublished: false,
    });
    expect(await workspace.select(approvedAnswers)).toMatchObject([
      { number: 1, ...DEMO_APPROVED_ANSWER, removedAt: null },
    ]);
  });
});
