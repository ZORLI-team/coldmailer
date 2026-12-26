// CR-220: what a reply holds, and what lets the held go on: a colleague's
// reply keeps an out-of-office pause; a reply from another address speaks for
// the person written to; triage handled before the arrival holds nobody; and a
// step whose outcome is found out later wakes its enrolment. Local D1 with the
// fake mail servers and a fake clock; no real mail host is reached.
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { eq, messages } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  db,
  enrolled,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  logger,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  replyTo,
  runtime,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { replyHolder, triageApplier } from "./handlers.ts";
import type { EnrollmentRow } from "./store.ts";
import { pauseEnrollment } from "./transitions.ts";
import { sendingUnblocker, settledWaker } from "./unblock-handlers.ts";

useSend();

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  moveToMonday(9);
  return { workspaceId, mailbox, sequenceId };
}

interface Reply {
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
}

const received = (row: EnrollmentRow, reply: Reply) =>
  eventOf("message.received", row.workspaceId as Id<"ws">, {
    ...reply,
    mailboxId: row.mailboxId,
    direction: "inbound",
  });

const triaged = (
  row: EnrollmentRow,
  reply: Reply,
  intent: string,
  actions: string[],
  resumeOn: string | null = null,
) =>
  eventOf("triage.completed", row.workspaceId as Id<"ws">, {
    ...reply,
    mailboxId: row.mailboxId,
    contactId: null,
    companyId: null,
    intent,
    confidence: 0.9,
    source: "agent",
    actions,
    reply: "none",
    resumeOn,
    followUpOn: null,
  });

describe("what a reply holds", () => {
  it("CR-220 a colleague's reply does not end an out-of-office pause", async () => {
    const { mailbox, sequenceId } = await setup();
    const domain = `fabrikam-${crypto.randomUUID().slice(0, 6)}.example`;
    const ana = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const ben = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    await check(ana);
    clock.advance(MS_PER_HOUR);
    await check(ben);
    const deps = handlerDeps();
    const away = await replyTo(ana);
    const resumeOn = new Date(clock.now() + 9 * MS_PER_DAY).toISOString().slice(0, 10);
    await handle(replyHolder(deps), received(ana, away));
    await handle(
      triageApplier(deps),
      triaged(ana, away, "out_of_office", ["pause_contact"], resumeOn),
    );
    const { resumeAt } = await enrollmentNow(ana);
    expect(resumeAt).toBeGreaterThan(clock.now());

    clock.advance(MS_PER_HOUR);
    const answer = await replyTo(ben);
    await handle(replyHolder(deps), received(ben, answer));
    expect(await enrollmentNow(ana)).toMatchObject({ pauseReason: "reply", resumeAt });
    await handle(triageApplier(deps), triaged(ben, answer, "objection", []));
    expect(await enrollmentNow(ana)).toMatchObject({
      status: "paused",
      pauseReason: "out_of_office",
      resumeAt,
    });
    expect(await enrollmentNow(ben)).toMatchObject({ status: "active" });
  });

  it("CR-220 a reply triaged before its arrival was handled holds nobody afterwards", async () => {
    const { mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    clock.advance(MS_PER_HOUR);
    const reply = await replyTo(row);
    const deps = handlerDeps();
    await handle(triageApplier(deps), triaged(row, reply, "auto_reply", []));
    await handle(replyHolder(deps), received(row, reply));
    expect(await enrollmentNow(row)).toMatchObject({ status: "active", pauseReason: null });
  });

  it("CR-220 a reply from another address of theirs also stops the company written to", async () => {
    const { mailbox, sequenceId } = await setup();
    const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
    const ana = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const ben = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    await check(ana);
    clock.advance(MS_PER_HOUR);
    const reply = await replyTo(ana, "ana.reyes@gmail.com");
    await handle(triageApplier(handlerDeps()), triaged(ana, reply, "interested", ["stop_company"]));
    for (const row of [ana, ben])
      expect(await enrollmentNow(row)).toMatchObject({ stopReason: "company_replied" });
  });
});

describe("what lets a step go on", () => {
  it("CR-220 filling in the footer frees the steps held for it", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    const cause = { correlationId: newId("cor"), causationId: null, actor: null };
    await pauseEnrollment({ runtime: runtime(), logger, cause }, row, "sending_blocked");
    const deps = handlerDeps();
    const changed = { scope: "workspace", section: "compliance_footer", version: 2 };
    await handle(sendingUnblocker(deps), eventOf("setting.changed", workspaceId, changed));
    expect(await enrollmentNow(row)).toMatchObject({ status: "active" });
    expect(deps.runs$.woken).toEqual([row.id]);
  });

  it("CR-220 a step marked not sent stops its enrolment and is never sent again", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    servers.failNext("smtp", "unavailable");
    await check(row);
    const data = db();
    const [message] = await data
      .forWorkspace(workspaceId)
      .select(messages, { where: eq(messages.idempotencyKey, `${row.id}:1`) });
    if (message === undefined) throw new Error("no message was claimed");
    await data
      .forWorkspace(workspaceId)
      .update(messages, { status: "failed", failureCode: "send.marked_failed" });
    const deps = handlerDeps();
    const failed = (settled: boolean) =>
      eventOf("send.failed", workspaceId, {
        messageId: message.id,
        mailboxId: mailbox.mailboxId,
        code: "send.marked_failed",
        retryable: false,
        attempt: 1,
        ...(settled ? { settled: true } : {}),
      });
    await handle(settledWaker(deps), failed(false));
    expect(deps.runs$.woken).toEqual([]);
    await handle(settledWaker(deps), failed(true));
    expect(deps.runs$.woken).toEqual([row.id]);
    clock.advance(MS_PER_HOUR);
    await check(row, 2);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "stopped",
      stopReason: "send_failed",
    });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
  });
});
