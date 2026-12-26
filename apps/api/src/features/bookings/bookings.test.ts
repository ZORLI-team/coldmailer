// CR-158: a booking by someone the workspace knows marks a meeting as booked
// and stops the emails to their company; a move or a cancellation follows it.
// Local D1 with fake mail servers and a fake clock; no scheduling tool is
// reached.
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { companies, contacts } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  db,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  handle,
  handlerDeps,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  sequenceIn,
  servers,
  smtpMailbox,
} from "../sequences/fixtures/sequences.ts";
import { enrollmentGuards } from "../sequences/guards.ts";
import { meetingStopper } from "../sequences/stop-handlers.ts";
import {
  booking,
  calcomConnected,
  calcomDelivers,
  call,
  eventOf,
  meetingEvents,
  meetingsIn,
  member,
  useBookings,
} from "./fixtures/bookings.ts";
import { upcomingMeetingGuard } from "./index.ts";

useBookings();

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  moveToMonday(9);
  const as = member(workspaceId);
  const calcom = await calcomConnected(as);
  const booked = async (uid: string, ...attendees: string[]) => {
    const response = await calcomDelivers(calcom, "BOOKING_CREATED", booking(uid, ...attendees));
    expect(response.status, await response.clone().text()).toBe(200);
  };
  /** Handles the workspace's latest `meeting.booked` as the engine does. */
  const stopped = async () => {
    const event = (await meetingEvents(workspaceId)).findLast((row) => row.type.endsWith("booked"));
    const deps = handlerDeps();
    const payload = event?.payload as Record<string, unknown>;
    await handle(meetingStopper(deps), eventOf("meeting.booked", workspaceId, payload));
    return deps.runs$.woken;
  };
  return { workspaceId, mailbox, sequenceId, as, calcom, booked, stopped };
}

describe("booked meetings", () => {
  it("CR-158 a booking stops the emails to who booked and to everyone at their company", async () => {
    const t = await setUp();
    const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
    const dana = await enrolled(t.mailbox, t.sequenceId, prospectAt(domain, "dana"));
    const lee = await enrolled(t.mailbox, t.sequenceId, prospectAt(domain, "lee"));
    const elsewhere = await enrolled(t.mailbox, t.sequenceId);
    await check(dana);
    await t.booked("b1", dana.address.toUpperCase());
    expect(await meetingsIn(t.workspaceId)).toMatchObject([
      { address: dana.address, status: "booked", startsAt: clock.now() + 2 * MS_PER_DAY },
    ]);
    expect(new Set(await t.stopped())).toEqual(new Set([dana.id, lee.id]));
    for (const row of [dana, lee])
      expect(await enrollmentNow(row)).toMatchObject({
        status: "stopped",
        stopReason: "meeting_booked",
      });
    expect(await enrollmentNow(elsewhere)).toMatchObject({ status: "active" });
    const stop = (await enrollmentEvents(t.workspaceId)).find(
      (row) => row.type === "enrollment.stopped",
    );
    expect(stop).toMatchObject({ version: 3, payload: { reason: "meeting_booked" } });
    // Only the first step ever went.
    clock.advance(10 * MS_PER_DAY);
    expect(await check(dana)).toEqual({ done: true, status: "stopped" });
    expect(servers.submissions(t.mailbox.address)).toHaveLength(1);
  });

  it("CR-158 a colleague we never wrote to counts for the company, a stranger or a personal address for nobody", async () => {
    const t = await setUp();
    const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
    const dana = await enrolled(t.mailbox, t.sequenceId, prospectAt(domain, "dana"));
    const gmail = await enrolled(t.mailbox, t.sequenceId, "dana.okafor.test@gmail.com");
    await t.booked("b1", "someone@stranger.example");
    await t.booked("b2", "another.person.test@gmail.com");
    expect(await meetingsIn(t.workspaceId)).toEqual([]);
    expect(await meetingEvents(t.workspaceId)).toEqual([]);
    await t.booked("b3", `boss@${domain}`);
    expect(await t.stopped()).toEqual([dana.id]);
    expect(await enrollmentNow(gmail)).toMatchObject({ status: "active" });
  });

  it("CR-158 a person known only as a contact is matched, with everyone else at their company", async () => {
    const t = await setUp();
    const companyId = newId("co");
    const contactId = newId("ct");
    const database = db();
    const workspace = database.forWorkspace(t.workspaceId);
    const domain = `acme-${crypto.randomUUID().slice(0, 8)}.example`;
    const added = { source: "csv", addedBy: "usr_owner", status: "active" } as const;
    // Their address is personal, so only the contact says which company they are at.
    const email = `dana.${companyId.toLowerCase()}@gmail.com`;
    await database.batch([
      workspace.insert(companies, { id: companyId, domain, name: "Acme", ...added }),
      workspace.insert(contacts, {
        id: contactId,
        email,
        companyId,
        name: "Dana Okafor",
        ...added,
      }),
    ]);
    const lee = await enrolled(t.mailbox, t.sequenceId, prospectAt(domain, "lee"));
    await t.booked("b1", email);
    expect(await meetingsIn(t.workspaceId)).toMatchObject([{ contactId, companyId }]);
    expect(await t.stopped()).toEqual([lee.id]);
    const company = await call(`/v1/companies/${companyId}`, t.as);
    expect(await company.json()).toMatchObject({ meeting: { contactId, provider: "calcom" } });
    const cancelled = await calcomDelivers(t.calcom, "BOOKING_CANCELLED", { uid: "b1" });
    expect(cancelled.status).toBe(200);
    expect(await (await call(`/v1/companies/${companyId}`, t.as)).json()).toMatchObject({
      meeting: null,
    });
    const timeline = await call(`/v1/companies/${companyId}/timeline`, t.as);
    const { items } = await timeline.json<{ items: { type: string }[] }>();
    const shown = items.filter((entry) => entry.type.startsWith("meeting_"));
    expect(shown).toHaveLength(2);
    for (const entry of shown)
      expect(entry).toMatchObject({ person: "Dana Okafor", provider: "calcom" });
  });

  it("CR-158 the same delivery twice records one meeting, and a move keeps it", async () => {
    const t = await setUp();
    const dana = await enrolled(t.mailbox, t.sequenceId);
    await t.booked("b1", dana.address);
    await t.booked("b1", dana.address);
    const later = new Date(clock.now() + 5 * MS_PER_DAY).toISOString();
    await calcomDelivers(t.calcom, "BOOKING_RESCHEDULED", {
      ...booking("b2", dana.address),
      rescheduleUid: "b1",
      startTime: later,
    });
    expect(await meetingsIn(t.workspaceId)).toMatchObject([
      { externalId: "b2", status: "booked", startsAt: Date.parse(later) },
    ]);
    expect(await meetingEvents(t.workspaceId)).toHaveLength(1);
  });

  it("CR-158 a cancelled meeting is marked, resumes nothing, and an old delivery never books it again", async () => {
    const t = await setUp();
    const dana = await enrolled(t.mailbox, t.sequenceId);
    await t.booked("b1", dana.address);
    await t.stopped();
    await calcomDelivers(t.calcom, "BOOKING_CANCELLED", { uid: "b1" });
    await calcomDelivers(t.calcom, "BOOKING_CANCELLED", { uid: "b1" });
    await t.booked("b1", dana.address);
    expect(await meetingsIn(t.workspaceId)).toMatchObject([{ status: "cancelled" }]);
    expect((await meetingEvents(t.workspaceId)).map((row) => row.type).sort()).toEqual([
      "meeting.booked",
      "meeting.cancelled",
    ]);
    expect(await enrollmentNow(dana)).toMatchObject({ status: "stopped" });
    // A booking that was cancelled before its handler ran stops nobody.
    const lee = await enrolled(t.mailbox, t.sequenceId, dana.address.replace("priya", "lee"));
    await t.stopped();
    expect(await enrollmentNow(lee)).toMatchObject({ status: "active" });
  });

  it("CR-158 nobody at the company joins a sequence while the meeting is ahead", async () => {
    const t = await setUp();
    const remove = enrollmentGuards.define("bookings", upcomingMeetingGuard);
    try {
      const dana = await enrolled(t.mailbox, t.sequenceId);
      await t.booked("b1", dana.address);
      await t.stopped();
      const colleague = dana.address.replace("priya", "lee");
      await expect(enrolled(t.mailbox, t.sequenceId, colleague)).rejects.toMatchObject({
        code: "booking.meeting_upcoming",
      });
      await enrolled(t.mailbox, t.sequenceId);
      clock.advance(3 * MS_PER_DAY);
      expect((await enrolled(t.mailbox, t.sequenceId, colleague)).status).toBe("active");
    } finally {
      remove();
    }
  });

  it("CR-158 an archived workspace takes no bookings", async () => {
    const { workspaceId, archive } = await provisionedWorkspace();
    const calcom = await calcomConnected(member(workspaceId));
    await archive();
    expect((await calcomDelivers(calcom, "PING")).status).toBe(404);
  });

  it("CR-223 a cancellation that arrives before its booking wins, and a moved booking's old notice books nothing", async () => {
    const t = await setUp();
    const dana = await enrolled(t.mailbox, t.sequenceId);
    await calcomDelivers(t.calcom, "BOOKING_CANCELLED", { uid: "late" });
    await t.booked("late", dana.address);
    expect(await meetingsIn(t.workspaceId)).toEqual([]);
    expect(await meetingEvents(t.workspaceId)).toEqual([]);

    const moved = { ...booking("b2", dana.address), rescheduleUid: "b1" };
    await calcomDelivers(t.calcom, "BOOKING_RESCHEDULED", moved);
    await t.booked("b1", dana.address);
    expect(await meetingsIn(t.workspaceId)).toMatchObject([{ externalId: "b2", status: "booked" }]);
    expect(await meetingEvents(t.workspaceId)).toHaveLength(1);
  });
});
