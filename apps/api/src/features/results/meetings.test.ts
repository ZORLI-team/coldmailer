// CR-158: booked meetings in results: one per person emailed, credited to
// the step and mailbox that last wrote before the booking, on the day they
// were first emailed, and gone again when the meeting is cancelled.
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { contacts, eq, meetings } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  enrolledInCampaign,
  eventOf,
  handled,
  send,
  stepSent,
  useRecordedWorkflows,
  useResultsClock,
  useReview,
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

type SetUp = Awaited<ReturnType<typeof enrolledInCampaign>>;
interface Counted {
  key: string;
  sent: number;
  meetings: number;
}

/** A meeting the bookings feature recorded, and its event handled. */
async function booked(setUp: SetUp, from: { contactId?: string; address: string }) {
  const id = newId("mtg");
  const database = db();
  const meeting = {
    provider: "calcom" as const,
    contactId: from.contactId ?? null,
    companyId: setUp.companyId,
    startsAt: clock.now() + MS_PER_DAY,
  };
  await database.batch([
    database.forWorkspace(setUp.workspaceId).insert(meetings, {
      ...meeting,
      id,
      connectionId: newId("bkc"),
      externalId: id,
      address: from.address,
      status: "booked",
      bookedAt: clock.now(),
    }),
  ]);
  const event = eventOf(setUp.workspaceId, "meeting.booked", { meetingId: id, ...meeting });
  await handled(event);
  // Delivered twice, counted once.
  await handled(event);
  return { id, ...meeting };
}

async function cancelled(setUp: SetUp, meeting: Awaited<ReturnType<typeof booked>>) {
  const { id, ...payload } = meeting;
  const database = db();
  const workspace = database.forWorkspace(setUp.workspaceId);
  const change = { status: "cancelled" as const, cancelledAt: clock.now() };
  await database.batch([workspace.update(meetings, change, eq(meetings.id, id))]);
  await handled(eventOf(setUp.workspaceId, "meeting.cancelled", { meetingId: id, ...payload }));
}

async function resultsOf(setUp: SetUp) {
  const response = await send("GET", "/v1/results?days=7", setUp.as);
  return await response.json<{ totals: Counted; byStep: Counted[]; byCampaign: Counted[] }>();
}

async function threadsOf(setUp: SetUp, query: Record<string, string>) {
  const search = new URLSearchParams({ days: "7", measure: "meetings", ...query });
  const response = await send("GET", `/v1/results/threads?${search.toString()}`, setUp.as);
  expect(response.status).toBe(200);
  return (await response.json<{ items: { enrollmentId: string; threadId: string }[] }>()).items;
}

/** One person emailed twice, two days apart. */
async function emailed() {
  const setUp = await enrolledInCampaign();
  const threadId = newId("thr");
  await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
  clock.advance(2 * MS_PER_DAY);
  await stepSent(setUp.workspaceId, { ...setUp, position: 2, threadId });
  const [contact] = await db()
    .forWorkspace(setUp.workspaceId)
    .select(contacts, { where: eq(contacts.id, setUp.contactId) });
  return { ...setUp, threadId, address: contact?.email ?? "" };
}

describe("booked meetings in results", () => {
  it("CR-158 a booking counts once for the person emailed, toward the last step before it", async () => {
    const setUp = await emailed();
    const from = { contactId: setUp.contactId, address: setUp.address };
    const first = await booked(setUp, from);
    const second = await booked(setUp, from);
    const results = await resultsOf(setUp);
    expect(results.totals).toMatchObject({ sent: 2, meetings: 1 });
    expect(results.byStep.map((step) => [step.key, step.meetings])).toEqual([
      ["1", 0],
      ["2", 1],
    ]);
    expect(results.byCampaign).toMatchObject([{ key: setUp.campaign.id, meetings: 1 }]);
    const listed = [{ enrollmentId: setUp.enrollmentId, threadId: setUp.threadId }];
    expect(await threadsOf(setUp, { dimension: "total", key: "all" })).toMatchObject(listed);
    expect(await threadsOf(setUp, { dimension: "step", key: "2" })).toMatchObject(listed);
    expect(await threadsOf(setUp, { dimension: "step", key: "1" })).toEqual([]);
    // They hold the other meeting still; without it, none.
    await cancelled(setUp, first);
    expect((await resultsOf(setUp)).totals.meetings).toBe(1);
    await cancelled(setUp, second);
    expect((await resultsOf(setUp)).totals.meetings).toBe(0);
    expect(await threadsOf(setUp, { dimension: "total", key: "all" })).toEqual([]);
  });

  it("CR-158 a colleague's booking is credited to whoever at the company was emailed", async () => {
    const setUp = await emailed();
    await booked(setUp, { address: "someone.else@unknown.example" });
    expect((await resultsOf(setUp)).totals.meetings).toBe(1);
  });

  it("CR-158 a booking by someone never emailed counts for no campaign", async () => {
    const setUp = await enrolledInCampaign();
    await booked(setUp, { address: "someone.else@unknown.example" });
    expect((await resultsOf(setUp)).totals.meetings).toBe(0);
  });
});
