// CR-226: a number on Results and the threads it opens cover the same people:
// both go by the day of the person's first email, not the day they answered.
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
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
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

describe("the period of a number and of its threads (CR-226)", () => {
  it("CR-226 a late reply to an early email is in neither the short period's number nor its list", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    clock.advance(40 * MS_PER_DAY);
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "interested" });
    const both = async (days: string) => {
      const results = await (
        await send("GET", `/v1/results?days=${days}`, setUp.as)
      ).json<{ totals: { replied: number } }>();
      const threads = await (
        await send(
          "GET",
          `/v1/results/threads?dimension=total&key=all&measure=replied&days=${days}`,
          setUp.as,
        )
      ).json<{ items: unknown[] }>();
      return [results.totals.replied, threads.items.length];
    };
    expect(await both("30")).toEqual([0, 0]);
    expect(await both("90")).toEqual([1, 1]);
  });
});
