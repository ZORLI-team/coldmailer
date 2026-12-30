// CR-255: wins in results: each counted once for the person emailed, for
// the campaign and persona that wrote to them, on the day of their first
// email; one with someone nobody emailed is left out.
import { RESULTS_PERIOD_DAYS_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  clock,
  enrolledInCampaign,
  send,
  stepSent,
  useRecordedWorkflows,
  useResultsClock,
  useReview,
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

interface Results {
  totals: { sent: number; wins: number };
  byPersona: { wins: number }[];
  byCampaign: { key: string; wins: number }[];
  byWin: { goal: string; win: string; label: string; count: number; times: number }[];
}
type SetUp = Awaited<ReturnType<typeof enrolledInCampaign>>;

const results = async ({ as }: SetUp, days = 7) =>
  await (await send("GET", `/v1/results?days=${String(days)}`, as)).json<Results>();

const record = async ({ as, contactId }: SetUp, win: string, more: object = {}) => {
  const body = { contactId, goal: "partner", win, ...more };
  const response = await send("POST", "/v1/wins", as, body);
  expect(response.status).toBe(200);
  return await response.json<{ id: string; campaignId: string | null }>();
};

describe("wins in results", () => {
  it("CR-255 count once a person, and each win by its name", async () => {
    const setUp = await enrolledInCampaign();
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    clock.advance(2 * MS_PER_DAY);
    const first = await record(setUp, "agreed");
    expect(first.campaignId).toBe(setUp.campaign.id);
    await record(setUp, "listed");
    const counted = await results(setUp);
    expect(counted).toMatchObject({
      totals: { sent: 1, wins: 1 },
      byPersona: [{ wins: 1 }],
      byCampaign: [{ key: setUp.campaign.id, wins: 1 }],
    });
    expect(counted.byWin.map(({ win, label, count }) => [win, label, count])).toEqual([
      ["agreed", "Agreed to partner", 1],
      ["listed", "They list us", 1],
    ]);
    // The first email went two days ago, before a period of one day.
    expect((await results(setUp, 1)).totals.wins).toBe(0);
    await send("POST", `/v1/wins/${first.id}/undo`, setUp.as);
    expect((await results(setUp)).byWin).toMatchObject([{ win: "listed" }]);
  });

  it("CR-259 one that happened again counts the person once and both times, up to a year back", async () => {
    const setUp = await enrolledInCampaign();
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    clock.advance(200 * MS_PER_DAY);
    await record(setUp, "agreed");
    await record(setUp, "agreed", { again: true });
    expect((await results(setUp, 90)).totals).toMatchObject({ sent: 0, wins: 0 });
    const year = await results(setUp, RESULTS_PERIOD_DAYS_MAX);
    expect(year.totals).toMatchObject({ sent: 1, wins: 1 });
    expect(year.byWin).toMatchObject([{ win: "agreed", count: 1, times: 2 }]);
  });

  it("CR-255 one with someone nobody emailed is kept, and not counted", async () => {
    const setUp = await enrolledInCampaign();
    expect((await record(setUp, "agreed")).campaignId).toBeNull();
    expect((await results(setUp)).totals.wins).toBe(0);
  });
});
