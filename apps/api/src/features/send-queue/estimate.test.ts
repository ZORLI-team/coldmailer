// CR-203: how long a batch would take before it is approved, through the API:
// the campaign's mailboxes, their daily limits and the emails already waiting.
import { RAMP_START_PER_DAY } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { mailboxes, sendingDomains, sequenceSteps } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "../campaigns/fixtures/campaigns.ts";
import { setSendingPaused } from "../sequences/fixtures/pause.ts";
import type { Estimate } from "./estimate.ts";

/** The answer when there is no time to give. */
const NO_TIME: Estimate = { firstAt: null, lastAt: null, sendingDays: 0, paused: false };

useReview();
useRecordedWorkflows();

/** The API's clock at 09:00 UTC on the next Monday. */
function nextMonday(): number {
  const day = Math.floor(clock.now() / MS_PER_DAY) * MS_PER_DAY;
  const days = (8 - new Date(day).getUTCDay()) % 7 || 7;
  clock.set(day + days * MS_PER_DAY + 9 * MS_PER_HOUR);
  return clock.now();
}

type Campaigning = Awaited<ReturnType<typeof launchedCampaign>>;

const path = (campaignId: string, count: number, timeZone = "UTC") =>
  `/v1/send-queue/estimate?campaignId=${campaignId}&count=${String(count)}&timeZone=${timeZone}`;

async function estimateFor({ as, campaign }: Campaigning, count: number): Promise<Estimate> {
  const response = await send("GET", path(campaign.id, count), as);
  expect(response.status).toBe(200);
  return await response.json<Estimate>();
}

describe("the estimate before approving (CR-203)", () => {
  it("CR-203 one email goes at once; more than a day's limit take more days", async () => {
    const each = await launchedCampaign();
    const monday = nextMonday();
    expect(await estimateFor(each, 1)).toEqual({
      firstAt: monday,
      lastAt: monday,
      sendingDays: 1,
      paused: false,
    });
    const batch = await estimateFor(each, RAMP_START_PER_DAY + 1);
    expect(batch).toMatchObject({ firstAt: monday, sendingDays: 2 });
    expect(batch.lastAt).toBeGreaterThan(clock.now() + 23 * MS_PER_HOUR);
  });

  it("CR-203 no time when none of the campaign's mailboxes can send", async () => {
    const each = await launchedCampaign();
    await db().forWorkspace(each.workspaceId).update(mailboxes, { removedAt: clock.now() });
    expect(await estimateFor(each, 3)).toEqual(NO_TIME);
  });

  it("CR-203 no time while the domain of the campaign's mailboxes fails its checks", async () => {
    const each = await launchedCampaign();
    await db().forWorkspace(each.workspaceId).update(sendingDomains, { status: "failing" });
    expect(await estimateFor(each, 3)).toEqual(NO_TIME);
  });

  it("CR-220 while all sending is paused there is no time, and it says why", async () => {
    const each = await launchedCampaign();
    await setSendingPaused(each.workspaceId, true);
    expect(await estimateFor(each, 3)).toEqual({ ...NO_TIME, paused: true });
  });

  it("CR-220 answers for a sequence whose first email waits some days", async () => {
    const each = await launchedCampaign();
    const monday = nextMonday();
    await db().forWorkspace(each.workspaceId).update(sequenceSteps, { delayDays: 2 });
    const later = await estimateFor(each, 1);
    expect(later.firstAt).toBeGreaterThanOrEqual(monday + 2 * MS_PER_DAY);
    expect(later.sendingDays).toBe(1);
  });

  it("CR-203 refuses an unknown campaign, a time zone that is none, and too few people", async () => {
    const { as, campaign } = await launchedCampaign();
    expect((await send("GET", path(newId("cmp"), 1), as)).status).toBe(404);
    expect((await send("GET", path(campaign.id, 1, "Mars"), as)).status).toBe(400);
    expect((await send("GET", path(campaign.id, 0), as)).status).toBe(400);
  });
});
