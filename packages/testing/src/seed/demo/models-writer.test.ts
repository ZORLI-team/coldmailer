// T-032: the demo workspace's AI models: the drafting profile, this month's
// spend per task and the `models` setting, rewritten (never doubled) when
// the seed runs again.
import { createDatabase, modelProfiles, modelSpend } from "@ce/db";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("demo models", () => {
  it("T-032 seeds drafting on Workers AI's large model, the month's spend at 61% of a $5 cap, once", async () => {
    const sqlite = sqliteD1();
    const db = createDatabase(sqlite.d1, { now });
    await seedDemoDatabase(db, { now });
    const result = await seedDemoDatabase(db, { now });
    const workspace = db.forWorkspace(result.workspaceId);
    expect(await workspace.select(modelProfiles)).toMatchObject([
      {
        slot: "workspace::drafting",
        task: "drafting",
        provider: "workers-ai",
        model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        keySource: "platform",
      },
    ]);
    const spend = await workspace.select(modelSpend);
    expect(spend.map((row) => [row.period, row.task, row.calls]).sort()).toEqual([
      ["2026-11", "drafting", 85],
      ["2026-11", "research", 226],
      ["2026-11", "triage", 412],
    ]);
    expect(spend.reduce((sum, row) => sum + row.costMicros, 0)).toBe(3_050_000);
    expect(sqlite.query("select value from settings where section = 'models'")).toEqual([
      {
        value: JSON.stringify({
          allowedProviders: ["workers-ai", "anthropic"],
          membersMayChoose: true,
          monthlySpendCapUsd: 5,
        }),
      },
    ]);
  });
});
