// T-044: the demo's persona, "Agency finance lead" at version 3 with
// versions 1 and 2 kept, every part with its why note, rewritten (never
// doubled) when the seed runs again.
import { createDatabase, personaVersions, personas } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { DEMO_PERSONA_PARTS } from "./personas-writer.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 16);
const now = () => NOW;

describe("the demo persona", () => {
  it("T-044 seeds the agency finance lead at version 3, earlier versions kept, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const { persona } = result.data;
    const workspace = db.forWorkspace(result.workspaceId);
    expect(await workspace.select(personas)).toMatchObject([
      { id: persona.id, name: "Agency finance lead", version: 3, offerId: result.data.offer.id },
    ]);
    const versions = await workspace.select(personaVersions);
    expect(
      versions.map((row) => [
        row.version,
        row.titles.values.length,
        row.disqualifiers.values.length,
      ]),
    ).toEqual([
      [1, 2, 0],
      [2, 4, 0],
      [3, 4, 2],
    ]);
    expect(versions[2]).toMatchObject({
      titles: { values: persona.titles, why: persona.titlesWhy },
      seniority: DEMO_PERSONA_PARTS.seniority,
      companies: { employeesMin: 20, employeesMax: 200, why: persona.companies.why },
      signals: { why: persona.buyingSignals.why },
      disqualifiers: { why: persona.skipWhen.why },
    });
    for (const part of [
      "titles",
      "seniority",
      "companies",
      "signals",
      "keywords",
      "negatives",
      "pains",
      "disqualifiers",
      "research",
    ] as const)
      expect(versions[2]?.[part].why).toEqual(expect.any(String));
  });
});
