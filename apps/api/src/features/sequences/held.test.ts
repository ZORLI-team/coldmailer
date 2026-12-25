// CR-139: a held enrolment tries again without announcing a pause and a
// resume each time; a mailbox removed during an out-of-office pause keeps
// that pause, and when it ends the enrolment waits for another mailbox.
import { INBOX_UNREAD_HOLD_MINUTES, SEQUENCE_BLOCKED_RETRY_HOURS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { enrollments, eq, mailboxes, mailboxSyncs, sendingDomains } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  db,
  engineContext,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  logger,
  moveToMonday,
  paramsOf,
  provisionedWorkspace,
  replyTo,
  runtime,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "./fixtures/sequences.ts";
import { checkEnrollment } from "./engine.ts";
import { inboxReadLately } from "./inbox-gate.ts";
import type { EnrollmentRow } from "./store.ts";
import { mailboxRemover } from "./stop-handlers.ts";
import { pauseEnrollment } from "./transitions.ts";

useSend();

const typesOf = async (workspaceId: Parameters<typeof enrollmentEvents>[0]) =>
  (await enrollmentEvents(workspaceId)).map((event) => event.type);

/** The inbound sync's last good read of the mailbox. */
async function readAt(mailbox: TestMailbox, lastReadAt: number) {
  const database = db();
  const workspace = database.forWorkspace(mailbox.workspaceId);
  await database.batch([
    workspace.delete(mailboxSyncs, eq(mailboxSyncs.mailboxId, mailbox.mailboxId)),
    workspace.insert(mailboxSyncs, {
      mailboxId: mailbox.mailboxId,
      cursor: "1:1",
      lastReadAt,
      lastResyncAt: null,
      watchExpiresAt: null,
      watchRenewAt: null,
    }),
  ]);
}

describe("an inbox that cannot be read (CR-191)", () => {
  const checkReally = async (row: EnrollmentRow, count: number) =>
    await checkEnrollment({ ...engineContext(), inboxGate: inboxReadLately }, paramsOf(row), count);

  it("CR-191 holds the follow-up, not the first email, and sends it once the inbox is read again", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await checkReally(row, 1);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);

    moveToMonday(9);
    const retry = SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
    // Never read at all.
    expect(await checkReally(row, 2)).toEqual({ done: false, waitMs: retry });
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
      stepsSent: 1,
    });
    // Read, but too long ago.
    clock.advance(retry);
    await readAt(mailbox, clock.now() - INBOX_UNREAD_HOLD_MINUTES * 60_000 - 1);
    expect((await checkReally(row, 3)).done).toBe(false);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);

    moveToMonday(9);
    await readAt(mailbox, clock.now() - INBOX_UNREAD_HOLD_MINUTES * 60_000);
    expect(await checkReally(row, 4)).toMatchObject({ done: true, status: "completed" });
    expect(servers.submissions(mailbox.address)).toHaveLength(2);
  });

  it("CR-191 a reply found when the inbox is read again keeps the follow-up from going out", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await checkReally(row, 1);
    moveToMonday(9);
    await checkReally(row, 2);
    await replyTo(await enrollmentNow(row));
    clock.advance(SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR);
    await readAt(mailbox, clock.now());
    await checkReally(row, 3);
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });
});

describe("held enrolments", () => {
  it("CR-139 a held enrolment tries again quietly and resumes once its step goes out", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    const row = await enrolled(failing, sequenceId);
    const retry = SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
    expect(await check(row)).toEqual({ done: false, waitMs: retry });
    clock.advance(retry);
    expect(await check(row, 2)).toEqual({ done: false, waitMs: retry });
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
      resumeAt: clock.now() + retry,
    });
    expect(await typesOf(workspaceId)).toEqual(["enrollment.started", "enrollment.paused"]);

    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(
          sendingDomains,
          { status: "passing", failingSince: null },
          eq(sendingDomains.domain, failing.address.split("@")[1] ?? ""),
        ),
    ]);
    moveToMonday(9);
    await check(row, 3);
    expect(await enrollmentNow(row)).toMatchObject({ status: "active", stepsSent: 1 });
    expect(servers.submissions(failing.address)).toHaveLength(1);
    expect(await typesOf(workspaceId)).toEqual([
      "enrollment.started",
      "enrollment.paused",
      "enrollment.resumed",
    ]);
  });

  it("CR-139 removing the mailbox keeps an out-of-office pause; when it ends the enrolment waits for a mailbox", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    const context = {
      runtime: runtime(),
      logger,
      cause: { correlationId: newId("cor"), causationId: null, actor: null },
    };
    const back = clock.now() + 2 * 24 * MS_PER_HOUR;
    await pauseEnrollment(context, row, "out_of_office", { resumeAt: back });
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(mailboxes, { removedAt: clock.now() }, eq(mailboxes.id, mailbox.mailboxId)),
    ]);
    await handle(
      mailboxRemover(handlerDeps()),
      eventOf("credential.removed", workspaceId, {
        mailboxId: mailbox.mailboxId,
        providerAppId: null,
        kind: "password",
        revokedAtProvider: false,
      }),
    );
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "out_of_office",
    });
    clock.advance(3 * 24 * MS_PER_HOUR);
    expect((await check(row)).done).toBe(false);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "mailbox_removed",
    });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
  });

  it("CR-139 a reply stored during the last checks before a step holds that step", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    moveToMonday(9);
    // A found contact: its address is checked again before the step, and meanwhile it replies.
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(enrollments, { contactId: newId("ct") }, eq(enrollments.id, row.id)),
    ]);
    const current = await enrollmentNow(row);
    const result = await checkEnrollment(
      {
        ...engineContext(),
        addressGate: async () => {
          await replyTo(current);
          return { allowed: true };
        },
      },
      paramsOf(row),
      2,
    );
    expect(result.done).toBe(false);
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });
});
