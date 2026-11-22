// T-039: the sequence engine's reply handlers (F-032): replies hold, triage
// stops or pauses, each waking the enrolment's Workflow. Local D1
// with the fake mail servers and a fake clock; no real mail host is reached.
import { OUT_OF_OFFICE_PAUSE_DAYS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  moveToMonday,
  MS_PER_HOUR,
  prospectAt,
  provisionedWorkspace,
  replyTo,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { replyHolder, triageApplier } from "./handlers.ts";
import type { EnrollmentRow } from "./store.ts";
import { MS_PER_DAY } from "./timing.ts";

useSend();

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  moveToMonday(9);
  return { workspaceId, mailbox, sequenceId };
}

/** Sends the enrolment's first email, then stores a reply from `from` an hour later. */
async function replied(row: EnrollmentRow, from: string = row.address) {
  await check(row);
  clock.advance(MS_PER_HOUR);
  return await replyTo(row, from);
}

function received(row: EnrollmentRow, ids: { messageId: Id<"msg">; threadId: Id<"thr"> }) {
  return eventOf("message.received", row.workspaceId as Id<"ws">, {
    ...ids,
    mailboxId: row.mailboxId,
    direction: "inbound",
  });
}

function triaged(
  row: EnrollmentRow,
  ids: { messageId: Id<"msg">; threadId: Id<"thr"> },
  intent: string,
  actions: string[],
  resumeOn: string | null = null,
) {
  return eventOf("triage.completed", row.workspaceId as Id<"ws">, {
    ...ids,
    mailboxId: row.mailboxId,
    contactId: null,
    companyId: null,
    intent,
    confidence: 0.9,
    source: "model",
    actions,
    reply: "none",
    resumeOn,
    followUpOn: null,
  });
}

describe("replies", () => {
  it("AC-F032-2 a reply holds the enrolment and wakes its Workflow; the event carries the reply's ids", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const ids = await replied(row);
    const deps = handlerDeps();
    const event = received(row, ids);
    expect(await handle(replyHolder(deps), event)).toEqual({ kind: "processed" });
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });
    expect(deps.runs$.woken).toEqual([row.id]);
    const paused = (await enrollmentEvents(workspaceId)).find(
      (each) => each.type === "enrollment.paused",
    );
    expect(paused).toMatchObject({
      correlationId: event.correlationId,
      causationId: event.id,
      subject: `enrollment:${row.id}`,
    });
    // CL-EVENT-03: delivered again, it is skipped; nothing changes twice.
    expect(await handle(replyHolder(deps), event)).toEqual({ kind: "skipped" });
    expect(deps.runs$.woken).toEqual([row.id]);
  });

  it("AC-F032-2 triage stop_company stops everyone at the company before another step goes out", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
    const ana = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const ben = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    const elsewhere = await enrolled(mailbox, sequenceId);
    const ids = await replied(ana);
    const deps = handlerDeps();
    await handle(replyHolder(deps), received(ana, ids));
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });
    await handle(
      triageApplier(deps),
      triaged(ana, ids, "interested", ["stop_company", "notify_owner"]),
    );
    for (const row of [ana, ben])
      expect(await enrollmentNow(row)).toMatchObject({
        status: "stopped",
        stopReason: "company_replied",
      });
    expect(await enrollmentNow(elsewhere)).toMatchObject({ status: "active" });
    expect(new Set(deps.runs$.woken)).toEqual(new Set([ana.id, ben.id]));
    const stopped = (await enrollmentEvents(workspaceId)).filter(
      (each) => each.type === "enrollment.stopped",
    );
    expect(stopped.map((each) => each.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ enrollmentId: ana.id, messageId: ids.messageId }),
        expect.objectContaining({ enrollmentId: ben.id, messageId: ids.messageId }),
      ]),
    );
    // A day later nothing is sent to either of them.
    clock.advance(3 * MS_PER_DAY);
    expect(await check(ben)).toEqual({ done: true, status: "stopped" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("AC-F032-2 stop_contact stops only the contact; held colleagues go on", async () => {
    const { mailbox, sequenceId } = await setup();
    const domain = `fabrikam-${crypto.randomUUID().slice(0, 6)}.example`;
    const ana = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const ben = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    const ids = await replied(ana);
    const deps = handlerDeps();
    await handle(replyHolder(deps), received(ana, ids));
    await handle(
      triageApplier(deps),
      triaged(ana, ids, "not_interested", ["stop_contact", "close_contact"]),
    );
    expect(await enrollmentNow(ana)).toMatchObject({ status: "stopped", stopReason: "replied" });
    const after = await enrollmentNow(ben);
    expect(after).toMatchObject({ status: "active", pauseReason: null });
    // The reply that was triaged no longer holds Ben.
    expect(after.repliesSeenAt).toBeGreaterThan(ben.repliesSeenAt);
    expect(await check(ben)).toMatchObject({ done: false });
    expect(await enrollmentNow(ben)).toMatchObject({ status: "active" });
  });

  it("AC-F032-2 an unsubscribe reply stops the contact as unsubscribed", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const ids = await replied(row);
    await handle(
      triageApplier(handlerDeps()),
      triaged(row, ids, "unsubscribe", ["suppress", "stop_contact"]),
    );
    expect(await enrollmentNow(row)).toMatchObject({
      status: "stopped",
      stopReason: "unsubscribed",
    });
  });

  it("AC-F032-2 an absence notice pauses until the day after the return date, then the steps go on", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const ids = await replied(row);
    const deps = handlerDeps();
    await handle(replyHolder(deps), received(row, ids));
    const resumeOn = new Date(clock.now() + 9 * MS_PER_DAY).toISOString().slice(0, 10);
    await handle(
      triageApplier(deps),
      triaged(row, ids, "out_of_office", ["pause_contact"], resumeOn),
    );
    const paused = await enrollmentNow(row);
    expect(paused).toMatchObject({
      status: "paused",
      pauseReason: "out_of_office",
      resumeAt: Date.parse(`${resumeOn}T00:00:00Z`),
    });
    const waiting = await check(row, 2);
    expect(waiting).toEqual({ done: false, waitMs: (paused.resumeAt ?? 0) - clock.now() });
    clock.set((paused.resumeAt ?? 0) + 9 * MS_PER_HOUR);
    expect(await check(row, 3)).toEqual({ done: true, status: "completed" });
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
  });

  it("AC-F032-2 an absence notice without a return date pauses for OUT_OF_OFFICE_PAUSE_DAYS", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const ids = await replied(row);
    await handle(
      triageApplier(handlerDeps()),
      triaged(row, ids, "out_of_office", ["pause_contact"]),
    );
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      resumeAt: clock.now() + OUT_OF_OFFICE_PAUSE_DAYS * MS_PER_DAY,
    });
  });

  it("an automatic reply asks for nothing: the held enrolment goes on", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const ids = await replied(row);
    const deps = handlerDeps();
    await handle(replyHolder(deps), received(row, ids));
    await handle(triageApplier(deps), triaged(row, ids, "auto_reply", []));
    expect(await enrollmentNow(row)).toMatchObject({ status: "active", pauseReason: null });
    clock.advance(3 * MS_PER_DAY);
    expect(await check(row, 2)).toEqual({ done: true, status: "completed" });
  });
});
