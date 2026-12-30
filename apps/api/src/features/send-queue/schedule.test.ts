// CR-206: everyone's emails over time: what left, what is due and what follows,
// from the enrolments, the sends counted and the mailbox's coordinator.
import { env } from "cloudflare:workers";
import { newId } from "@ce/core/ids";
import { MS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import { campaigns, resultSends } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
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
import { schedule } from "./schedule.ts";

useSend();

async function setup() {
  const { workspaceId } = await provisionedWorkspace();
  const sequenceId = await sequenceIn(workspaceId);
  const read = () =>
    schedule({ runtime: runtime(), logger, workspaceId, coordinators: env.MAILBOX_COORDINATOR });
  return { workspaceId, sequenceId, read };
}

describe("the send schedule (CR-206)", () => {
  it("CR-206 shows the emails that left, the one due and the later ones in order", async () => {
    const { workspaceId, sequenceId, read } = await setup();
    const mailbox = await smtpMailbox(workspaceId);
    const monday = moveToMonday(9);
    const row = await enrolled(mailbox, sequenceId);
    await runtime()
      .db.forWorkspace(workspaceId)
      .insert(resultSends, {
        messageId: newId("msg"),
        enrollmentId: row.id,
        position: 1,
        mailboxId: mailbox.mailboxId,
        domain: "example.com",
        sentAt: monday - MS_PER_HOUR,
      });
    clock.advance(1);
    const { items, paused, complete } = await read();
    expect({ paused, complete }).toEqual({ paused: false, complete: true });
    const [person] = items;
    expect(person).toMatchObject({ enrollmentId: row.id, email: row.address, campaignId: null });
    // CR-238: whose working hours it goes out in, so the app can say the time there too.
    expect(person?.timeZone).toBe(row.timeZone);
    const emails = person?.emails ?? [];
    expect(emails.map((each) => each.state)).toEqual([
      "sent",
      "due",
      ...emails.slice(2).map(() => "planned"),
    ]);
    expect(emails.length).toBeGreaterThan(2);
    const times = emails.map((each) => each.at ?? 0);
    expect(times).toEqual([...times].sort((left, right) => left - right));
  });

  it("CR-260 leaves out the emails due after their campaign's last day", async () => {
    const { workspaceId, sequenceId, read } = await setup();
    const mailbox = await smtpMailbox(workspaceId);
    const endsOn = new Date(moveToMonday(9)).toISOString().slice(0, 10);
    await runtime()
      .db.forWorkspace(workspaceId)
      .insert(campaigns, {
        ...{ id: newId("cmp"), name: "The fair", offerId: null, sequenceId, endsOn },
        ...{ personaId: newId("prs"), personaVersion: 1, subjects: [], footer: null },
        ...{ status: "active", createdBy: "usr_owner", updatedBy: "usr_owner" },
      });
    await enrolled(mailbox, sequenceId);
    clock.advance(1);
    const { items } = await read();
    expect(items.map(({ emails }) => emails.map(({ step }) => step))).toEqual([[1]]);
    clock.advance(3 * MS_PER_DAY);
    expect((await read()).items).toEqual([]);
  });

  it("CR-206 an email its mailbox cannot send is held, comes first and has no time", async () => {
    const { workspaceId, sequenceId, read } = await setup();
    const mailbox = await smtpMailbox(workspaceId);
    const failing = await smtpMailbox(workspaceId, { domainStatus: "failing" });
    moveToMonday(9);
    const goes = await enrolled(mailbox, sequenceId);
    const held = await enrolled(failing, sequenceId);
    const { items } = await read();
    expect(items.map((each) => each.enrollmentId)).toEqual([held.id, goes.id]);
    expect(items[0]?.emails).toEqual([{ step: 1, state: "held", at: null }]);
  });
});
