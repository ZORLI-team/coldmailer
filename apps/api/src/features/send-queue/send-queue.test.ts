// CR-202: the emails waiting to be sent, with what each waits for and when it
// should go, from the enrolments and their mailbox's coordinator.
import { RAMP_START_PER_DAY } from "@ce/core/constants";
import { env } from "cloudflare:workers";
import { newId } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { beforeAll, describe, expect, it } from "vitest";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import {
  coordinatorOverrides,
  setCoordinatorOverrides,
} from "../../objects/mailbox-coordinator/overrides.ts";
import {
  check,
  clock,
  enrolled,
  logger,
  moveToMonday,
  provisionedWorkspace,
  runtime,
  sequenceIn,
  smtpMailbox,
} from "../sequences/fixtures/sequences.ts";
import { useSend } from "../send/fixtures/send.ts";
import { waitingEmails } from "./waiting.ts";

useSend();
// Even gaps: between two random ones wide apart, a later email may fit.
beforeAll(() => {
  setCoordinatorOverrides({ ...coordinatorOverrides(), random: () => 0.5 });
});

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  const list = () =>
    waitingEmails({
      runtime: runtime(),
      logger,
      workspaceId,
      coordinators: env.MAILBOX_COORDINATOR,
    });
  return { workspaceId, mailbox, sequenceId, list };
}

describe("emails waiting to be sent (CR-202)", () => {
  it("CR-202 lists what is due and not sent, soonest first, and says when the daily limit holds it", async () => {
    const { mailbox, sequenceId, list } = await setup();
    const monday = moveToMonday(9);
    const rows = [];
    for (let index = 0; index < RAMP_START_PER_DAY + 2; index += 1) {
      rows.push(await enrolled(mailbox, sequenceId));
      clock.advance(1);
    }
    for (const row of rows) await check(row);
    const { items, complete } = await list();
    expect(complete).toBe(true);
    // The first left at once; its follow-up is not due yet, so it is not listed.
    expect(items.map((each) => each.enrollmentId)).toEqual(rows.slice(1).map((row) => row.id));
    expect(items.map((each) => each.waitsFor)).toEqual([
      ...Array.from({ length: RAMP_START_PER_DAY - 1 }, () => "gap"),
      "daily_cap",
      "daily_cap",
    ]);
    const last = items.at(-1);
    expect(last).toMatchObject({ mailboxAddress: mailbox.address, step: 1, campaignId: null });
    expect(last?.expectedAt).toBeGreaterThanOrEqual(monday + 24 * MS_PER_HOUR);
    expect(last?.expectedAt).toBeLessThan(monday + 26 * MS_PER_HOUR);
  });

  it("CR-202 an email approved at night waits for the send window; a paused mailbox has no time to give", async () => {
    const { workspaceId, mailbox, sequenceId, list } = await setup();
    const night = moveToMonday(3);
    await enrolled(mailbox, sequenceId);
    expect((await list()).items).toMatchObject([
      { waitsFor: "window", expectedAt: night + 5 * MS_PER_HOUR },
    ]);
    await coordinatorFor(env.MAILBOX_COORDINATOR, mailbox.mailboxId).pauseSends({
      mailboxId: mailbox.mailboxId,
      workspaceId,
      correlationId: newId("cor"),
    });
    expect((await list()).items).toMatchObject([{ waitsFor: "paused", expectedAt: null }]);
  });

  it("CR-202 a mailbox whose domain fails its checks has no time to give", async () => {
    const { workspaceId, sequenceId, list } = await setup();
    moveToMonday(9);
    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    await enrolled(failing, sequenceId);
    expect((await list()).items).toMatchObject([{ waitsFor: "paused", expectedAt: null }]);
  });
});
