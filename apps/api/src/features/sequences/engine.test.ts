// T-039: one check of an enrolment, as its SequenceWorkflow makes it (F-032).
// Local D1, R2 and the mailbox's coordinator with the fake SMTP and IMAP
// servers and a fake clock; no real mail host is reached.
import { SEND_SPACING_MAX_SECONDS, SEQUENCE_BLOCKED_RETRY_HOURS } from "@ce/core/constants";
import { eq, sendingDomains, settings as settingRows } from "@ce/db";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { complianceFooterFor, WORKSPACE_FOOTER } from "./fixtures/footer.ts";
import { createSettings, createSettingsRegistry } from "../../platform/settings/index.ts";
import { suppressAddress } from "../suppression/index.ts";
import {
  check,
  clock,
  db,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  env,
  logger,
  moveToMonday,
  MS_PER_HOUR,
  prospectAt,
  provisionedWorkspace,
  replyTo,
  runtime,
  sequenceIn,
  servers,
  smtpMailbox,
  useSend,
} from "./fixtures/sequences.ts";
import { testModeSection } from "./settings.ts";
import { stopEnrollment } from "./transitions.ts";
import { MS_PER_DAY } from "./timing.ts";

useSend();

const MS_PER_SECOND = 1000;

async function setup() {
  const { workspaceId, archive } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  return { workspaceId, mailbox, sequenceId, archive };
}

describe("the send window", () => {
  it("AC-F032-1 each step waits until the next send window in the prospect's time zone", async () => {
    const { mailbox, sequenceId } = await setup();
    const start = moveToMonday(6);
    const row = await enrolled(mailbox, sequenceId, prospectAt(), { timeZone: "America/New_York" });
    // 06:00 UTC is 01:00 in New York: the first email waits for 08:00 there.
    expect(await check(row)).toEqual({ done: false, waitMs: 7 * MS_PER_HOUR });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    clock.set(start + 7 * MS_PER_HOUR);
    expect(await check(row, 2)).toEqual({ done: false, waitMs: 0 });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);

    // The follow-up is due three days later at 13:00 UTC (08:00 in New York): inside the window.
    const next = await check(row, 3);
    expect(next).toEqual({ done: false, waitMs: 3 * MS_PER_DAY });
    // Checked on Thursday at 18:00 New York time (closed): it waits for Friday 08:00 there.
    clock.set(start + 3 * MS_PER_DAY + 17 * MS_PER_HOUR);
    const late = await check(row, 4);
    expect(late).toEqual({ done: false, waitMs: 14 * MS_PER_HOUR });
  });

  it("AC-F032-1 test mode skips the send window for the mailboxes it lists, and only those", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    const other = await smtpMailbox(workspaceId);
    moveToMonday(3);
    const settings = createSettings({
      runtime: runtime(),
      cache: {
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
        clear: () => Promise.resolve(),
      },
      logger,
      sections: createSettingsRegistry().define(testModeSection),
    }).forInstance();
    const current = await settings.read("test_mode");
    await settings.update(
      "test_mode",
      { value: { enabled: true, mailboxIds: [mailbox.mailboxId] }, version: current.version },
      { actor: "usr_admin", correlationId: newId("cor") },
    );
    try {
      const listed = await enrolled(mailbox, sequenceId);
      const unlisted = await enrolled(other, sequenceId);
      expect(await check(listed)).toEqual({ done: false, waitMs: 0 });
      expect(servers.submissions(mailbox.address)).toHaveLength(1);
      expect(await check(unlisted)).toEqual({ done: false, waitMs: 5 * MS_PER_HOUR });
    } finally {
      const now = await settings.read("test_mode");
      await settings.update(
        "test_mode",
        { value: { enabled: false, mailboxIds: [] }, version: now.version },
        { actor: "usr_admin", correlationId: newId("cor") },
      );
    }
  });
});

describe("pre-send checks", () => {
  it("AC-F032-3 a stored reply holds the next step before triage has run, and records why", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    clock.advance(MS_PER_HOUR);
    const { messageId } = await replyTo(row);
    clock.advance(3 * MS_PER_DAY);
    const held = await check(row, 2);
    expect(held.done).toBe(false);
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
    expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });
    expect(messageId).toMatch(/^msg_/);
    const events = await enrollmentEvents(workspaceId);
    expect(events.map((event) => [event.type, event.payload])).toContainEqual([
      "enrollment.paused",
      expect.objectContaining({ reason: "reply", enrollmentId: row.id }),
    ]);
  });

  it("AC-F032-3 a colleague's reply holds the company's other enrolments too", async () => {
    const { mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
    const first = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    await check(first);
    const second = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    clock.advance(MS_PER_HOUR);
    await replyTo(first, prospectAt(domain, "ana"));
    expect((await check(second)).done).toBe(false);
    expect(await enrollmentNow(second)).toMatchObject({ status: "paused", pauseReason: "reply" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("AC-F032-3 a suppressed address stops the run and records it as suppressed", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    await suppressAddress(
      { runtime: runtime(), logger },
      {
        workspaceId,
        address: row.address,
        reason: "manual",
        contactId: null,
        unsubscribe: null,
        actor: "usr_owner",
        correlationId: newId("cor"),
      },
    );
    clock.advance(3 * MS_PER_DAY);
    expect(await check(row, 2)).toEqual({ done: true, status: "stopped" });
    expect(await enrollmentNow(row)).toMatchObject({ status: "stopped", stopReason: "suppressed" });
    expect(servers.submissions(mailbox.address)).toHaveLength(1);
  });

  it("AC-F032-3 a company stopped by a reply stops every other enrolment there", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const domain = `fabrikam-${crypto.randomUUID().slice(0, 6)}.example`;
    const replied = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    const other = await enrolled(mailbox, sequenceId, prospectAt(domain, "ben"));
    await stopEnrollment(
      {
        runtime: runtime(),
        logger,
        cause: { correlationId: newId("cor"), causationId: null, actor: null },
      },
      replied,
      "company_replied",
    );
    expect(await check(other)).toEqual({ done: true, status: "stopped" });
    expect(await enrollmentNow(other)).toMatchObject({ stopReason: "company_replied" });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    const stopped = (await enrollmentEvents(workspaceId)).filter(
      (event) => event.type === "enrollment.stopped",
    );
    expect(stopped.map((event) => event.payload)).toEqual([
      expect.objectContaining({ enrollmentId: replied.id, reason: "company_replied" }),
      expect.objectContaining({ enrollmentId: other.id, reason: "company_replied", stepsSent: 0 }),
    ]);
  });

  it("AC-F032-3 CR-123 an unhealthy mailbox or a failing domain holds the run, which tries again later", async () => {
    const { workspaceId, sequenceId } = await setup();
    moveToMonday(9);
    const pausedBox = await smtpMailbox(workspaceId);
    const bounced = await enrolled(pausedBox, sequenceId);
    await check(bounced);
    // Its one email bounced and one is enough here: the coordinator pauses the mailbox.
    await coordinatorFor(env.MAILBOX_COORDINATOR, pausedBox.mailboxId).recordBounce({
      mailboxId: pausedBox.mailboxId,
      workspaceId,
      key: `${bounced.id}:1`,
      policy: { bouncePauseMin: 1 },
      correlationId: newId("cor"),
    });
    clock.advance(SEND_SPACING_MAX_SECONDS * MS_PER_SECOND);
    const onPaused = await enrolled(pausedBox, sequenceId);
    const retry = SEQUENCE_BLOCKED_RETRY_HOURS * MS_PER_HOUR;
    expect(await check(onPaused)).toEqual({ done: false, waitMs: retry });
    expect(await enrollmentNow(onPaused)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
      stopReason: null,
    });
    expect(servers.submissions(pausedBox.address)).toHaveLength(1);

    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    const onFailing = await enrolled(failing, sequenceId);
    expect(await check(onFailing)).toEqual({ done: false, waitMs: retry });
    expect(await enrollmentNow(onFailing)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
    });
    expect(servers.submissions(failing.address)).toHaveLength(0);

    // The domain passes again; at the retry time the step goes.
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
    clock.advance(retry);
    await check(onFailing, 2);
    expect(await enrollmentNow(onFailing)).toMatchObject({ status: "active", pauseReason: null });
    expect(servers.submissions(failing.address)).toHaveLength(1);
  });

  it("CR-123 FLOW-2 an email sent for no campaign ends with the workspace's compliance footer", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    await complianceFooterFor(workspaceId);
    const row = await enrolled(mailbox, sequenceId);
    await check(row);
    const [message] = servers.submissions(mailbox.address).map((each) => each.raw);
    const encoded = (message ?? "")
      .slice((message ?? "").indexOf("\r\n\r\n") + 4)
      .replace(/\s/g, "");
    const body = new TextDecoder().decode(
      Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
    );
    expect(body).toContain(WORKSPACE_FOOTER.optOutLine);
    expect(body.trimEnd().endsWith(WORKSPACE_FOOTER.postalAddress)).toBe(true);
  });

  it("CR-139 a footer cleared after enrolment holds the step instead of sending it bare", async () => {
    const { workspaceId, mailbox, sequenceId } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    const database = db();
    await database.batch([
      database
        .forWorkspace(workspaceId)
        .update(
          settingRows,
          { value: { postalAddress: "", optOutLine: "" } },
          eq(settingRows.section, "compliance_footer"),
        ),
    ]);
    expect(await check(row)).toMatchObject({ done: false });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "sending_blocked",
    });
  });

  it("AC-F012-2 an archived workspace's enrolments stop before any step", async () => {
    const { mailbox, sequenceId, archive } = await setup();
    moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await archive();
    expect(await check(row)).toEqual({ done: true, status: "stopped" });
    expect(await enrollmentNow(row)).toMatchObject({ stopReason: "workspace_archived" });
    expect(servers.submissions(mailbox.address)).toHaveLength(0);
  });
});
