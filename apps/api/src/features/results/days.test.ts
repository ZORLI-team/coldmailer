// CR-206: the results day by day, every day of the period and only it.
import { resultCounts } from "@ce/db";
import { describe, expect, it } from "vitest";
import { provisionedWorkspace, runtime } from "../sequences/fixtures/sequences.ts";
import { useSend } from "../send/fixtures/send.ts";
import { byDay } from "./days.ts";

useSend();

const NOW = Date.parse("2026-03-04T12:00:00Z");
const ZERO = { contacted: 0, unsubscribed: 0, bounced: 0, meetings: 0, drafts: 0, unedited: 0 };

describe("results by day (CR-206)", () => {
  it("CR-206 answers every day of the period, quiet ones with zeros, for the campaign asked", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const workspace = runtime().db.forWorkspace(workspaceId);
    const count = (campaign: string, day: string, sent: number, dimension = "total" as const) =>
      workspace.insert(resultCounts, {
        ...{ campaign, day, dimension, key: "all", label: null },
        ...{ ...ZERO, sent, replied: 1, positive: 0 },
      });
    await count("*", "2026-03-01", 9);
    await count("*", "2026-03-02", 5);
    await count("*", "2026-03-04", 7);
    await count("cmp_other", "2026-03-04", 2);
    const days = (campaignId: string | null) => byDay(workspace, { campaignId, days: 3, now: NOW });
    expect(await days(null)).toEqual([
      { day: "2026-03-02", sent: 5, replied: 1, positive: 0 },
      { day: "2026-03-03", sent: 0, replied: 0, positive: 0 },
      { day: "2026-03-04", sent: 7, replied: 1, positive: 0 },
    ]);
    expect((await days("cmp_other")).map(({ sent }) => sent)).toEqual([0, 0, 2]);
  });
});
