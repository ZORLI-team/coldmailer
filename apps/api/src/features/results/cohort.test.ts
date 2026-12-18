// CR-139: a reply counts on the day its enrolment's first cold email went,
// so a period shows the people contacted in it and how many of them
// replied, instead of this week's replies over this week's sends.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  clock,
  enrolledInCampaign,
  replyTriaged,
  send,
  stepSent,
  useRecordedWorkflows,
  useResultsClock,
  useReview,
  type As,
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

interface Totals {
  sent: number;
  contacted: number;
  replied: number;
}

async function totalsOf(as: As, days: number): Promise<Totals> {
  const response = await send("GET", `/v1/results?days=${String(days)}`, as);
  expect(response.status).toBe(200);
  return (await response.json<{ totals: Totals }>()).totals;
}

describe("results by first contact", () => {
  it("CR-139 a late reply counts with the people contacted on the day of their first email", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    clock.advance(10 * 24 * 60 * 60 * 1000);
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "interested" });
    expect(await totalsOf(setUp.as, 7)).toMatchObject({ sent: 0, contacted: 0, replied: 0 });
    expect(await totalsOf(setUp.as, 30)).toMatchObject({ sent: 1, contacted: 1, replied: 1 });
  });
});
