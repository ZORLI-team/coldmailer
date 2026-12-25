// T-054: results (F-043). Rates by persona, angle, step and mailbox are
// counted from the send and reply events (`message.sent`,
// `triage.completed`, `unsubscribe.received`), grouped by the enrolment
// events (`enrollment.started`, `angle.approved`); never from opens
// (AC-F043-1, AC-F043-2). Every group lists the threads behind it
// (AC-F043-3). Reading needs resources.read; the threads threads.read_shared.
import { newId } from "@ce/core/ids";
import { eq, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import { handlers } from "../../events/handlers/index.ts";
import {
  clock,
  db,
  enrolledInCampaign,
  eventOf,
  handled,
  member,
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
  positive: number;
  unsubscribed: number;
  meetings: number;
}
interface Results {
  totals: Omit<Group, "key" | "label">;
  byPersona: Group[];
  byAngle: Group[];
  byStep: Group[];
  byMailbox: Group[];
  byCampaign: Group[];
  byModel: {
    key: string;
    kind: string;
    model: string;
    label: string;
    drafts: number;
    unedited: number;
  }[];
  busyDomains: { domain: string; sent: number; limit: number }[];
  partial: boolean;
}
interface ThreadPage {
  items: {
    threadId: string | null;
    contactId: string | null;
    readable: boolean;
    intent: string | null;
  }[];
  next: number | null;
}

async function resultsOf(as: As, query = ""): Promise<Results> {
  const response = await send("GET", `/v1/results${query}`, as);
  expect(response.status).toBe(200);
  return await response.json<Results>();
}

async function threadsOf(as: As, query: Record<string, string>): Promise<ThreadPage> {
  const response = await send(
    "GET",
    `/v1/results/threads?${new URLSearchParams(query).toString()}`,
    as,
  );
  expect(response.status).toBe(200);
  return await response.json<ThreadPage>();
}

const USE_CASE = "Automate reminders for a large book of monthly retainer invoices.";

describe("/v1/results", () => {
  it("AC-F043-1 rates are counted from the send and reply events, per persona, angle, step and mailbox", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    expect((await resultsOf(setUp.as)).totals).toEqual({
      sent: 0,
      contacted: 0,
      replied: 0,
      positive: 0,
      unsubscribed: 0,
      bounced: 0,
      meetings: 0,
    });
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    clock.advance(3 * 24 * 60 * 60 * 1000);
    await stepSent(setUp.workspaceId, { ...setUp, position: 2, threadId });
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "interested" });

    const results = await resultsOf(setUp.as);
    // Two emails to one person: the reply rate divides by the person (CR-139).
    const none = { unsubscribed: 0, bounced: 0, meetings: 0 };
    const counts = { sent: 2, contacted: 1, replied: 1, positive: 1, ...none };
    expect(results.totals).toEqual(counts);
    expect(results.byPersona).toEqual([
      { key: setUp.persona.id, label: expect.any(String) as string, ...counts },
    ]);
    expect(results.byAngle).toEqual([{ key: USE_CASE.toLowerCase(), label: USE_CASE, ...counts }]);
    expect(results.byStep).toEqual([
      { key: "1", label: "1", ...counts, sent: 1, replied: 0, positive: 0 },
      { key: "2", label: "2", ...counts, sent: 1, contacted: 0 },
    ]);
    expect(results.byMailbox).toEqual([
      {
        key: setUp.mailboxId,
        label: expect.stringMatching(/@trybrightside\.example$/) as string,
        ...counts,
      },
    ]);
    expect(results.partial).toBe(false);
    // CR-150: every campaign's own totals in the same answer, and none when one is asked for.
    expect(results.byCampaign).toEqual([
      { key: setUp.campaign.id, label: expect.any(String) as string, ...counts },
    ]);
    expect((await resultsOf(setUp.as, `?campaignId=${setUp.campaign.id}`)).byCampaign).toEqual([]);
    // One campaign, or another one that sent nothing.
    expect((await resultsOf(setUp.as, `?campaignId=${setUp.campaign.id}`)).totals).toEqual(counts);
    expect((await resultsOf(setUp.as, `?campaignId=${newId("cmp")}`)).totals.sent).toBe(0);
  });

  it("AC-F043-1 a cold email counts once its message.sent is handled, and once only", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    const messageId = await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    const again = eventOf(setUp.workspaceId, "message.sent", {
      messageId,
      mailboxId: setUp.mailboxId,
      purpose: "cold",
      threadId,
    });
    await handled(again);
    await handled(again);
    expect((await resultsOf(setUp.as)).totals.sent).toBe(1);
  });

  it("AC-F043-1 the results carry no opens or clicks", async () => {
    const setUp = await enrolledInCampaign();
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    const results = await resultsOf(setUp.as);
    expect(Object.keys(results.totals).sort()).toEqual([
      "bounced",
      "contacted",
      "meetings",
      "positive",
      "replied",
      "sent",
      "unsubscribed",
    ]);
    expect(JSON.stringify(results)).not.toMatch(/open|click/i);
  });

  it("AC-F043-2 machine-labelled tracking events are excluded: results read no tracking event", () => {
    const read = handlers
      .list()
      .filter((each) => each.handler.startsWith("results."))
      .map((each) => each.type)
      .sort();
    expect(read).toEqual([
      "angle.approved",
      "bounce.detected",
      "enrollment.started",
      "meeting.booked",
      "meeting.cancelled",
      "message.sent",
      "triage.completed",
      "unsubscribe.received",
    ]);
    expect(read.filter((type) => /open|click|track/.test(type))).toEqual([]);
  });

  it("AC-F043-1 automatic mail is not a reply; a later reply is not counted twice; a relabel moves the count", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "out_of_office" });
    expect((await resultsOf(setUp.as)).totals.replied).toBe(0);
    const first = await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "question" });
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "question" });
    expect((await resultsOf(setUp.as)).totals).toMatchObject({ replied: 1, positive: 0 });
    // A person relabels the counted reply as interested, then as not interested.
    await replyTriaged(setUp.workspaceId, {
      ...setUp,
      threadId,
      intent: "interested",
      messageId: first,
    });
    expect((await resultsOf(setUp.as)).totals).toMatchObject({ replied: 1, positive: 1 });
  });

  it("AC-F043-1 an unsubscribe from the link or a reply counts once", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    const messageId = await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    const link = eventOf(setUp.workspaceId, "unsubscribe.received", {
      addressHash: "a".repeat(64),
      source: "one_click",
      messageId,
    });
    await handled(link);
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "unsubscribe" });
    expect((await resultsOf(setUp.as)).totals).toEqual({
      sent: 1,
      contacted: 1,
      replied: 1,
      positive: 0,
      unsubscribed: 1,
      bounced: 0,
      meetings: 0,
    });
  });

  it("AC-F043-1 the period counts UTC days back from today", async () => {
    const setUp = await enrolledInCampaign();
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    clock.advance(40 * 24 * 60 * 60 * 1000);
    expect((await resultsOf(setUp.as)).totals.sent).toBe(0);
    expect((await resultsOf(setUp.as, "?days=90")).totals.sent).toBe(1);
    expect((await send("GET", "/v1/results?days=91", setUp.as)).status).toBe(400);
  });

  it("AC-F043-3 each group lists the threads it counts", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    await replyTriaged(setUp.workspaceId, { ...setUp, threadId, intent: "meeting_request" });
    const results = await resultsOf(setUp.as);
    const groups = [
      ["total", "all"],
      ["persona", results.byPersona[0]?.key],
      ["angle", results.byAngle[0]?.key],
      ["why_now", "something_changed"],
      ["step", results.byStep[0]?.key],
      ["mailbox", results.byMailbox[0]?.key],
    ] as const;
    for (const [dimension, key] of groups)
      for (const measure of ["sent", "replied", "positive"])
        expect(await threadsOf(setUp.as, { dimension, key: key ?? "", measure })).toEqual({
          items: [
            expect.objectContaining({
              threadId,
              contactId: setUp.contactId,
              readable: true,
              intent: "meeting_request",
            }),
          ],
          next: null,
        });
    expect(
      (await threadsOf(setUp.as, { dimension: "total", key: "all", measure: "unsubscribed" }))
        .items,
    ).toEqual([]);
  });

  it("AC-F043-3 threads of a mailbox the member may not see are left out", async () => {
    const setUp = await enrolledInCampaign();
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId: newId("thr") });
    const owner = await threadsOf(setUp.as, { dimension: "total", key: "all", measure: "sent" });
    expect(owner.items).toHaveLength(1);
    // The mailbox becomes its owner's private one.
    const data = db();
    await data.batch([
      data
        .forWorkspace(setUp.workspaceId)
        .update(
          resourceScopes,
          { scope: "personal" },
          eq(resourceScopes.resourceId, setUp.mailboxId),
        ),
    ]);
    const still = await threadsOf(setUp.as, { dimension: "total", key: "all", measure: "sent" });
    expect(still.items).toHaveLength(1);
    const colleague = member(setUp.workspaceId);
    const hidden = await threadsOf(colleague, { dimension: "total", key: "all", measure: "sent" });
    expect(hidden.items).toEqual([]);
  });

  it("CL-SEC-01 results need resources.read and their threads threads.read_shared", async () => {
    const setUp = await enrolledInCampaign();
    const reading = { ...setUp.as, deny: "resources.read" as const };
    expect((await send("GET", "/v1/results", reading)).status).toBe(403);
    const threads = { ...setUp.as, deny: "threads.read_shared" as const };
    const path = "/v1/results/threads?dimension=total&key=all&measure=sent";
    expect((await send("GET", path, threads)).status).toBe(403);
    expect((await send("GET", path.replace("sent", "opened"), setUp.as)).status).toBe(400);
  });
});
