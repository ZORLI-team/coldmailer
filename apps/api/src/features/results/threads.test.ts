// CR-210: the threads behind a number are the ones it counted: an unsubscribe
// under its step and mailbox, and an outcome on the day of the first email.
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  clock,
  enrolledInCampaign,
  eventOf,
  handled,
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

async function read<T>(as: As, path: string): Promise<T> {
  const response = await send("GET", path, as);
  expect(response.status, path).toBe(200);
  return await response.json<T>();
}
const threads = async (as: As, query: string) =>
  (
    await read<{ items: { threadId: string | null }[] }>(as, `/v1/results/threads?${query}`)
  ).items.map(({ threadId }) => threadId);

describe("the threads behind a result (CR-210)", () => {
  it.each(["link", "reply"])(
    "CR-210 an unsubscribe by %s is listed under its step and its mailbox",
    async (how) => {
      const setUp = await enrolledInCampaign();
      const threadId = newId("thr");
      const messageId = await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
      await (how === "reply"
        ? replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "unsubscribe" })
        : handled(
            eventOf(setUp.workspaceId, "unsubscribe.received", {
              addressHash: "a".repeat(64),
              source: "one_click",
              messageId,
            }),
          ));
      const measure = "measure=unsubscribed";
      expect(await threads(setUp.as, `dimension=step&key=1&${measure}`)).toEqual([threadId]);
      expect(await threads(setUp.as, `dimension=step&key=2&${measure}`)).toEqual([]);
      expect(
        await threads(setUp.as, `dimension=mailbox&key=${setUp.mailboxId}&${measure}`),
      ).toEqual([threadId]);
    },
  );

  it("CR-210 a reply is listed in the period its first email went in, as it is counted", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    clock.advance(10 * MS_PER_DAY);
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "interested" });
    for (const [days, expected] of [
      [7, []],
      [30, [threadId]],
    ] as const) {
      const results = await read<{ totals: { replied: number } }>(
        setUp.as,
        `/v1/results?days=${String(days)}`,
      );
      expect(results.totals.replied).toBe(expected.length);
      const query = `dimension=total&key=all&measure=replied&days=${String(days)}`;
      expect(await threads(setUp.as, query)).toEqual(expected);
    }
  });
});
