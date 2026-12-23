// CR-163: results by subject line and with bounces. A subject line is the
// one written in the campaign or sequence (an A/B line is one group whoever
// it went to), or the subject as sent when the AI writes all of it. A hard
// bounce counts once per person, on the day of their first email; a soft
// one, and a bounce of an email no sequence sent, do not count.
import { newId, type Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { subjectOf } from "./keys.ts";
import {
  clock,
  enrolledInCampaign,
  eventOf,
  handled,
  messageRow,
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

interface Group {
  key: string;
  label: string;
  sent: number;
  contacted: number;
  replied: number;
  bounced: number;
}
type Results = Record<"bySubject" | "byStep" | "byMailbox", Group[]> & { totals: Group };

async function resultsOf(as: As, query = ""): Promise<Results> {
  const response = await send("GET", `/v1/results${query}`, as);
  expect(response.status).toBe(200);
  return await response.json<Results>();
}

async function bounced(
  { workspaceId, mailboxId }: { workspaceId: Id<"ws">; mailboxId: Id<"mbx"> },
  bouncedMessageId: string,
  kind: "hard" | "soft",
) {
  await handled(
    eventOf(workspaceId, "bounce.detected", {
      mailboxId,
      messageId: newId("msg"),
      bouncedMessageId,
      kind,
      status: kind === "hard" ? "5.1.1" : "4.2.2",
      recipientHash: "0".repeat(64),
    }),
  );
}

describe("results by subject line", () => {
  it("CR-163 follow-ups and replies count toward the first email's subject line", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    await stepSent(setUp.workspaceId, { ...setUp, position: 2, threadId });
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "interested" });
    const { bySubject } = await resultsOf(setUp.as);
    expect(bySubject).toEqual([
      expect.objectContaining({
        key: "reminders for 120+ retainers",
        label: "Reminders for 120+ retainers",
        sent: 2,
        contacted: 1,
        replied: 1,
      }),
    ]);
    const threads = await send(
      "GET",
      `/v1/results/threads?dimension=subject&key=${encodeURIComponent(bySubject[0]?.key ?? "")}&measure=replied`,
      setUp.as,
    );
    expect(await threads.json()).toMatchObject({ items: [{ enrollmentId: setUp.enrollmentId }] });
  });

  it("CR-163 a written line is grouped as written, one the AI writes as it was sent", () => {
    expect(subjectOf("Question about {{company}}", "Question about Northwind")).toEqual({
      subjectKey: "question about {{company}}",
      subjectLabel: "Question about {{company}}",
    });
    expect(subjectOf("{{ai:subject}}", "Your  reminder emails")).toEqual({
      subjectKey: "your reminder emails",
      subjectLabel: "Your reminder emails",
    });
    expect(subjectOf(null, " ")).toBeNull();
  });
});

describe("bounces in results", () => {
  it("CR-163 a hard bounce counts once, by step, mailbox and subject, on the first email's day", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    const messageId = await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    await bounced(setUp, messageId, "soft");
    expect((await resultsOf(setUp.as)).totals.bounced).toBe(0);
    clock.advance(10 * 24 * 60 * 60 * 1000);
    await bounced(setUp, messageId, "hard");
    await bounced(setUp, messageId, "hard");
    const results = await resultsOf(setUp.as);
    for (const group of [
      results.totals,
      results.byStep[0],
      results.byMailbox[0],
      results.bySubject[0],
    ])
      expect(group).toMatchObject({ sent: 1, bounced: 1 });
    expect((await resultsOf(setUp.as, "?days=7")).totals.bounced).toBe(0);
    const threads = await send(
      "GET",
      "/v1/results/threads?dimension=step&key=1&measure=bounced",
      setUp.as,
    );
    expect(await threads.json()).toMatchObject({
      items: [{ enrollmentId: setUp.enrollmentId, mailboxId: setUp.mailboxId, threadId }],
    });
  });

  it("CR-163 a bounce of an email no sequence sent is not counted", async () => {
    const setUp = await enrolledInCampaign();
    const id = newId("msg");
    await messageRow(setUp.workspaceId, {
      id,
      mailboxId: setUp.mailboxId,
      threadId: newId("thr"),
      purpose: "reply",
      idempotencyKey: `${newId("drf")}:1`,
    });
    await bounced(setUp, id, "hard");
    expect((await resultsOf(setUp.as)).totals.bounced).toBe(0);
  });
});
