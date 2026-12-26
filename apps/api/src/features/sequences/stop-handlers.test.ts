// T-039: the sequence engine's wholesale handlers (F-032): hard bounces and
// suppressions stop, a removed mailbox pauses and an archived workspace
// stops, each waking the enrolments' Workflows. Local D1 with the fake mail
// servers and a fake clock; no real mail host is reached.
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { keepProblem } from "../deliverability/store.ts";
import { addressHashOf } from "../suppression/index.ts";
import {
  check,
  enrolled,
  enrollmentEvents,
  clock,
  db,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { bounceStopper } from "./bounce-stop.ts";
import { sendingUnblocker } from "./unblock-handlers.ts";
import { mailboxRemover, suppressionStopper, workspaceArchiver } from "./stop-handlers.ts";

useSend();

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  moveToMonday(9);
  return { workspaceId, mailbox, sequenceId };
}

describe("bounces, suppressions, mailboxes and workspaces", () => {
  it("AC-F032-2 a hard bounce stops the enrolment whose step bounced; a soft one does not", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    const sent = await enrollmentNow(row);
    const bounce = (kind: "hard" | "soft") =>
      eventOf("bounce.detected", workspaceId, {
        messageId: newId("msg"),
        bouncedMessageId: sent.firstMessageId,
        mailboxId: mailbox.mailboxId,
        kind,
        status: kind === "hard" ? "5.1.1" : "4.2.2",
        recipientHash: "0".repeat(64),
      });
    const deps = handlerDeps();
    await handle(bounceStopper(deps), bounce("soft"));
    expect(await enrollmentNow(row)).toMatchObject({ status: "active" });
    await handle(bounceStopper(deps), bounce("hard"));
    expect(await enrollmentNow(row)).toMatchObject({ status: "stopped", stopReason: "bounced" });
    expect(deps.runs$.woken).toEqual([row.id]);
  });

  it.each([
    ["5.7.1", "stopped"],
    ["4.7.28", "active"],
    ["5.4.5", "active"],
  ])("CR-169 a first soft bounce with %s leaves the enrolment %s", async (code, status) => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    const sent = await enrollmentNow(row);
    await handle(
      bounceStopper(handlerDeps()),
      eventOf("bounce.detected", workspaceId, {
        messageId: newId("msg"),
        bouncedMessageId: sent.firstMessageId,
        mailboxId: mailbox.mailboxId,
        kind: "soft",
        status: code,
        recipientHash: "0".repeat(64),
      }),
    );
    expect(await enrollmentNow(row)).toMatchObject({
      status,
      stopReason: status === "stopped" ? "not_delivered" : null,
    });
  });

  it("CR-169 a second email to them that soft bounces stops the enrolment", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    const sent = await enrollmentNow(row);
    const recipientHash = "0".repeat(64);
    const earlier = {
      id: newId("msg"),
      mailboxId: mailbox.mailboxId,
      fromAddress: mailbox.address,
    };
    const database = db();
    await database.batch([
      keepProblem(database.forWorkspace(workspaceId), earlier, {
        recipientHash,
        problem: "soft_bounced",
        status: "4.4.7",
        occurredAt: clock.now(),
      }),
    ]);
    await handle(
      bounceStopper(handlerDeps()),
      eventOf("bounce.detected", workspaceId, {
        messageId: newId("msg"),
        bouncedMessageId: sent.firstMessageId,
        mailboxId: mailbox.mailboxId,
        kind: "soft",
        status: "4.2.2",
        recipientHash,
      }),
    );
    expect(await enrollmentNow(row)).toMatchObject({
      status: "stopped",
      stopReason: "not_delivered",
    });
  });

  it("AC-F023-3 a suppressed address stops every enrolment of it, in every workspace", async () => {
    const first = await setup();
    const second = await setup();
    const address = prospectAt();
    const here = await enrolled(first.mailbox, first.sequenceId, address);
    const there = await enrolled(second.mailbox, second.sequenceId, address);
    const someoneElse = await enrolled(second.mailbox, second.sequenceId);
    const deps = handlerDeps();
    await handle(
      suppressionStopper(deps),
      eventOf("contact.suppressed", first.workspaceId, {
        addressHash: await addressHashOf(address),
        reason: "unsubscribed",
        contactId: null,
      }),
    );
    for (const row of [here, there])
      expect(await enrollmentNow(row)).toMatchObject({
        status: "stopped",
        stopReason: "unsubscribed",
      });
    expect(await enrollmentNow(someoneElse)).toMatchObject({ status: "active" });
    expect(new Set(deps.runs$.woken)).toEqual(new Set([here.id, there.id]));
    // Each stop is recorded in its own workspace.
    expect((await enrollmentEvents(second.workspaceId)).map((each) => each.type)).toContain(
      "enrollment.stopped",
    );
  });

  it("AC-F018-4 removing a mailbox pauses its enrolments (no pool mailbox exists to move them to)", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const other = await smtpMailbox(workspaceId);
    const onRemoved = await enrolled(mailbox, sequenceId);
    const onOther = await enrolled(other, sequenceId);
    const deps = handlerDeps();
    await handle(
      mailboxRemover(deps),
      eventOf("credential.removed", workspaceId, {
        mailboxId: mailbox.mailboxId,
        providerAppId: null,
        kind: "password",
        revokedAtProvider: false,
      }),
    );
    expect(await enrollmentNow(onRemoved)).toMatchObject({
      status: "paused",
      pauseReason: "mailbox_removed",
    });
    expect(await enrollmentNow(onOther)).toMatchObject({ status: "active" });
    expect(deps.runs$.woken).toEqual([onRemoved.id]);
    // It stays paused: its Workflow waits, and sends nothing.
    expect((await check(onRemoved)).done).toBe(false);
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
  });

  it("AC-F012-2 workspace.archived stops the workspace's sequences: no further step is sent", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const rows = [await enrolled(mailbox, sequenceId), await enrolled(mailbox, sequenceId)];
    const deps = handlerDeps();
    await handle(workspaceArchiver(deps), eventOf("workspace.archived", null, { workspaceId }));
    for (const row of rows)
      expect(await enrollmentNow(row)).toMatchObject({
        status: "stopped",
        stopReason: "workspace_archived",
      });
    expect(new Set(deps.runs$.woken)).toEqual(new Set(rows.map((row) => row.id)));
    for (const row of rows) expect(await check(row)).toEqual({ done: true, status: "stopped" });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
  });

  it("CR-123 FLOW-1 a mailbox back to sending frees the enrolments it held, and only those", async () => {
    const { workspaceId, sequenceId } = await setup();
    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    const other = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    const held = await enrolled(failing, sequenceId, prospectAt());
    const elsewhere = await enrolled(other, sequenceId, prospectAt());
    await check(held);
    await check(elsewhere);
    expect(await enrollmentNow(held)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
    });
    const deps = handlerDeps();
    await handle(
      sendingUnblocker(deps),
      eventOf("mailbox.resumed", workspaceId, { mailboxId: failing.mailboxId, reason: "manual" }),
    );
    expect(await enrollmentNow(held)).toMatchObject({ status: "active", pauseReason: null });
    expect(await enrollmentNow(elsewhere)).toMatchObject({ status: "paused" });
    expect(deps.runs$.woken).toEqual([held.id]);
  });

  it("CR-123 FLOW-1 a domain passing frees blocked enrolments; a failing check frees none", async () => {
    const { workspaceId, sequenceId } = await setup();
    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    const held = await enrolled(failing, sequenceId, prospectAt());
    await check(held);
    const deps = handlerDeps();
    const checked = (status: "passing" | "failing") =>
      eventOf("domain.checked", workspaceId, {
        domainId: newId("dom"),
        status,
        trigger: "daily",
        failed: [],
      });
    await handle(sendingUnblocker(deps), checked("failing"));
    expect(await enrollmentNow(held)).toMatchObject({ status: "paused" });
    clock.advance(1);
    await handle(sendingUnblocker(deps), checked("passing"));
    expect(await enrollmentNow(held)).toMatchObject({ status: "active" });
    expect(deps.runs$.woken).toEqual([held.id]);
  });
});
