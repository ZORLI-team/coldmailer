// T-053: a campaign's mailbox pool (AC-F018-4, CR-041, CR-059) and the
// company rules of enrolment (CR-061): a removed mailbox's enrolments move
// to another mailbox of the pool, or wait paused when none is left; a
// colleague enrolled after a company's reply is held by it as colleagues
// enrolled before it are. Local D1 and the fake SMTP and IMAP servers.
import { newId, type Id } from "@ce/core/ids";
import { campaignMailboxes, campaigns, enrollments } from "@ce/db";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import "../../events/handlers/index.ts";
import { reassignWaiting } from "../campaigns/pool.ts";
import { findCampaign } from "../campaigns/store.ts";
import { poolMailbox } from "./campaign.ts";
import {
  check,
  clock,
  db,
  enrolled,
  enrollmentEvents,
  enrollmentNow,
  eventOf,
  handle,
  handlerDeps,
  logger,
  moveToMonday,
  prospectAt,
  provisionedWorkspace,
  recordingRuns,
  replyTo,
  runtime,
  sequenceIn,
  smtpMailbox,
  useSend,
  type TestMailbox,
} from "./fixtures/sequences.ts";
import { mailboxRemover } from "./stop-handlers.ts";

useSend();

async function campaignWithPool(workspaceId: Id<"ws">, pool: readonly TestMailbox[]) {
  const sequenceId = await sequenceIn(workspaceId);
  const campaignId = newId("cmp");
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  await data.batch([
    workspace.insert(campaigns, {
      id: campaignId,
      name: "Agency finance leads",
      offerId: null,
      personaId: newId("prs"),
      personaVersion: 1,
      sequenceId,
      subjects: [],
      footer: null,
      status: "active",
      createdBy: "usr_owner",
      updatedBy: "usr_owner",
      launchedAt: null,
      launchedBy: null,
      pausedAt: null,
    }),
    ...pool.map((mailbox) =>
      workspace.insert(campaignMailboxes, {
        campaignId,
        mailboxId: mailbox.mailboxId,
        addedBy: "usr_owner",
      }),
    ),
  ]);
  return { sequenceId, campaignId };
}

const removed = (mailbox: TestMailbox) =>
  eventOf("credential.removed", mailbox.workspaceId, {
    mailboxId: mailbox.mailboxId,
    providerAppId: null,
    kind: "password",
    revokedAtProvider: false,
  });

/** `count` running enrolments from `mailbox`, copies of one enrolled the usual way. */
async function runningFrom(mailbox: TestMailbox, sequenceId: Id<"seq">, count: number) {
  const row = await enrolled(mailbox, sequenceId);
  const data = db();
  const workspace = data.forWorkspace(mailbox.workspaceId);
  await data.batch(
    Array.from({ length: count - 1 }, () =>
      workspace.insert(enrollments, { ...row, id: newId("enr"), address: prospectAt() }),
    ),
  );
}

describe("a campaign's mailbox pool", () => {
  it("CR-139 a new enrolment goes to the mailbox with the fewest, counted past a page", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const busy = await smtpMailbox(workspaceId);
    const lighter = await smtpMailbox(workspaceId);
    const { sequenceId, campaignId } = await campaignWithPool(workspaceId, [busy, lighter]);
    await runningFrom(busy, sequenceId, 60);
    await runningFrom(lighter, sequenceId, 55);
    const usable = () => Promise.resolve(true);
    expect(await poolMailbox(db(), workspaceId, campaignId, { usable })).toBe(lighter.mailboxId);
  });

  it("AC-F018-4 a removed mailbox's enrolments move to another mailbox of the pool", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const first = await smtpMailbox(workspaceId);
    const second = await smtpMailbox(workspaceId);
    const { sequenceId, campaignId } = await campaignWithPool(workspaceId, [first, second]);
    const row = await enrolled(first, sequenceId);
    const deps = handlerDeps();
    await handle(mailboxRemover(deps), removed(first));
    expect(await enrollmentNow(row)).toMatchObject({
      status: "active",
      mailboxId: second.mailboxId,
      providerThreadId: null,
    });
    expect((await enrollmentEvents(workspaceId)).at(-1)).toMatchObject({
      type: "enrollment.moved",
      payload: {
        enrollmentId: row.id,
        campaignId,
        fromMailboxId: first.mailboxId,
        mailboxId: second.mailboxId,
      },
    });
    expect(deps.runs$.woken).toEqual([row.id]);
  });

  it("AC-F018-4 with no other mailbox left it waits paused, and goes on once the pool has one", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const only = await smtpMailbox(workspaceId);
    const { sequenceId, campaignId } = await campaignWithPool(workspaceId, [only]);
    const row = await enrolled(only, sequenceId);
    await handle(mailboxRemover(handlerDeps()), removed(only));
    expect(await enrollmentNow(row)).toMatchObject({
      status: "paused",
      pauseReason: "mailbox_removed",
      mailboxId: only.mailboxId,
    });

    const added = await smtpMailbox(workspaceId);
    const data = db();
    await data.batch([
      data.forWorkspace(workspaceId).insert(campaignMailboxes, {
        campaignId,
        mailboxId: added.mailboxId,
        addedBy: "usr_owner",
      }),
    ]);
    const campaign = await findCampaign(data, workspaceId, campaignId);
    if (campaign === null) throw new Error("no campaign");
    const runs = recordingRuns();
    const cause = { correlationId: newId("cor"), causationId: null, actor: "usr_owner" };
    expect(
      await reassignWaiting({ runtime: runtime(), logger, cause, runs }, workspaceId, campaign),
    ).toEqual([row.id]);
    expect(await enrollmentNow(row)).toMatchObject({
      status: "active",
      pauseReason: null,
      mailboxId: added.mailboxId,
    });
    expect(runs.woken).toEqual([row.id]);
  });

  it("AC-F032-5 CR-061 a colleague enrolled after a company's reply is held by it until triage", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await smtpMailbox(workspaceId);
    const sequenceId = await sequenceIn(workspaceId);
    moveToMonday(10);
    const domain = `copperleaf-${crypto.randomUUID().slice(0, 8)}.example`;
    const first = await enrolled(mailbox, sequenceId, prospectAt(domain, "priya"));
    expect(await check(first)).toEqual({ done: false, waitMs: 0 });
    clock.advance(60_000);
    await replyTo(first);
    clock.advance(60_000);
    expect(await check(first, 2)).toMatchObject({ done: false });
    expect(await enrollmentNow(first)).toMatchObject({ status: "paused", pauseReason: "reply" });

    clock.advance(60_000);
    const colleague = await enrolled(mailbox, sequenceId, prospectAt(domain, "ana"));
    expect(colleague.repliesSeenAt).toBe((await enrollmentNow(first)).repliesSeenAt);
    expect(colleague.repliesSeenAt).toBeLessThan(clock.now());
    await check(colleague);
    expect(await enrollmentNow(colleague)).toMatchObject({
      status: "paused",
      pauseReason: "reply",
      stepsSent: 0,
    });

    // At another company, a new enrolment starts accounting for replies at once.
    const elsewhere = await enrolled(mailbox, sequenceId, prospectAt());
    expect(elsewhere.repliesSeenAt).toBe(clock.now());
  });
});
