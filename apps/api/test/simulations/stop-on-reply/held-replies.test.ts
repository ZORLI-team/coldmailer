// T-041: the cases the stop-on-reply simulation found, pinned down (F-032,
// AC-F032-5): a reply's triage lets the enrolments it held go on only once
// every other reply holding them is triaged and none of those stops them,
// and an out-of-office pause does not hide an earlier reply still waiting.
// Local D1 with the fake mail servers and a fake clock; no real mail host.
import { OUT_OF_OFFICE_PAUSE_DAYS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  check,
  clock,
  enrolled,
  enrollmentNow,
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
} from "../../../src/features/sequences/fixtures/sequences.ts";
import { triageApplier } from "../../../src/features/sequences/handlers.ts";
import type { EnrollmentRow } from "../../../src/features/sequences/store.ts";
import { MS_PER_DAY } from "../../../src/features/sequences/timing.ts";
import { storeTriage, triage, type TriagedReply } from "./triage-rows.ts";

useSend();

/** Three colleagues at one company, each sent the first email. */
async function company() {
  const { workspaceId } = await provisionedWorkspace();
  const mailbox = await smtpMailbox(workspaceId);
  const sequenceId = await sequenceIn(workspaceId);
  moveToMonday(9);
  const domain = `contoso-${crypto.randomUUID().slice(0, 6)}.example`;
  const [ana, ben, cy] = [
    await enrolled(mailbox, sequenceId, prospectAt(domain, "ana")),
    await enrolled(mailbox, sequenceId, prospectAt(domain, "ben")),
    await enrolled(mailbox, sequenceId, prospectAt(domain, "cy")),
  ];
  for (const row of [ana, ben, cy]) {
    await check(row);
    clock.advance(MS_PER_HOUR);
  }
  return { mailbox, ana, ben, cy, applier: triageApplier(handlerDeps()) };
}

async function replied(row: EnrollmentRow): Promise<TriagedReply> {
  clock.advance(MS_PER_HOUR);
  const ids = await replyTo(row);
  return { workspaceId: row.workspaceId as Id<"ws">, mailboxId: row.mailboxId, ...ids };
}

/** The enrolment's Workflow checks it and finds the reply: it is held. */
async function heldNow(row: EnrollmentRow) {
  await check(row, 2);
  expect(await enrollmentNow(row)).toMatchObject({ status: "paused", pauseReason: "reply" });
}

/** Steps sent to the enrolment's contact so far. */
function sentTo(row: EnrollmentRow): number {
  return servers.submissions().filter((each) => each.recipients.includes(row.address)).length;
}

/**
 * Checks the enrolment as its Workflow would once its follow-up fell due,
 * until a step leaves, it ends or it is held.
 */
async function laterCheck(row: EnrollmentRow) {
  clock.advance(3 * MS_PER_DAY);
  const before = sentTo(row);
  for (let count = 2; count < 12; count += 1) {
    const result = await check(row, count);
    if (result.done || sentTo(row) > before) return;
    if ((await enrollmentNow(row)).status === "paused") return;
    clock.advance(result.waitMs);
  }
}

describe("replies waiting for triage", () => {
  it("AC-F032-5 a colleague's triage does not let a step go to a contact whose own reply waits for a person", async () => {
    const { ana, ben, applier } = await company();
    const bens = await replied(ben);
    await storeTriage(bens, null);
    const anas = await replied(ana);
    await heldNow(ben);
    expect((await triage(applier, anas, "wrong_person")).kind).toBe("processed");

    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });

    // A person picks Ben's intent: his enrolment stops as replied.
    await triage(applier, bens, "not_interested");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "stopped", stopReason: "replied" });
    expect(sentTo(ben)).toBe(1);
  });

  it("AC-F032-5 a silent colleague stays held while an earlier reply at the company waits for triage", async () => {
    const { ana, ben, cy, applier } = await company();
    const anas = await replied(ana);
    const cys = await replied(cy);
    await heldNow(ben);
    expect((await triage(applier, cys, "objection")).kind).toBe("processed");

    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });

    // Ana's reply is triaged too, and stops only her: Ben goes on and gets his follow-up.
    await triage(applier, anas, "not_interested");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "active" });
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(2);
  });

  it("AC-F032-5 replies triaged in either order release a silent colleague exactly once both are", async () => {
    const { ana, ben, cy, applier } = await company();
    const anas = await replied(ana);
    const cys = await replied(cy);
    await heldNow(ben);
    await triage(applier, anas, "not_interested");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });
    await triage(applier, cys, "wrong_person");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "active" });
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(2);
  });

  it("AC-F032-5 a stored decision to stop the company holds everyone before its handler has run", async () => {
    const { ana, ben, cy, applier } = await company();
    const anas = await replied(ana);
    const cys = await replied(cy);
    await heldNow(ben);
    // Ana's reply is decided "interested" (stop the company), but its event has not arrived yet.
    await storeTriage(anas, "interested");
    await triage(applier, cys, "objection");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);
    await triage(applier, anas, "interested");
    expect(await enrollmentNow(ben)).toMatchObject({
      status: "stopped",
      stopReason: "company_replied",
    });
  });
});

/** Moves the clock past the out-of-office pause of a reply without a return date. */
function pastTheirReturn() {
  clock.advance((OUT_OF_OFFICE_PAUSE_DAYS + 1) * MS_PER_DAY);
}

describe("an out-of-office reply after a reply waiting for triage", () => {
  it("AC-F032-5 a contact's out-of-office pause does not hide a colleague's earlier reply waiting for a person", async () => {
    const { ana, ben, applier } = await company();
    const anas = await replied(ana);
    await storeTriage(anas, null);
    const bens = await replied(ben);
    await heldNow(ben);
    expect((await triage(applier, bens, "out_of_office")).kind).toBe("processed");

    pastTheirReturn();
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });

    // A person picks Ana's intent, which stops only her: Ben is back and gets his follow-up.
    await triage(applier, anas, "not_interested");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "active" });
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(2);
  });

  it("AC-F032-5 a contact's out-of-office pause does not hide their own earlier reply waiting for a person", async () => {
    const { ben, applier } = await company();
    const first = await replied(ben);
    await storeTriage(first, null);
    const away = await replied(ben);
    await heldNow(ben);
    await triage(applier, away, "out_of_office");

    pastTheirReturn();
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);
    expect(await enrollmentNow(ben)).toMatchObject({ status: "paused", pauseReason: "reply" });

    await triage(applier, first, "not_interested");
    expect(await enrollmentNow(ben)).toMatchObject({ status: "stopped", stopReason: "replied" });
    expect(sentTo(ben)).toBe(1);
  });

  it("AC-F032-5 the earlier reply's triage during the out-of-office pause leaves the pause to run its course", async () => {
    const { ana, ben, applier } = await company();
    const anas = await replied(ana);
    await storeTriage(anas, null);
    const bens = await replied(ben);
    await heldNow(ben);
    await triage(applier, bens, "out_of_office");
    await triage(applier, anas, "objection");
    expect(await enrollmentNow(ben)).toMatchObject({
      status: "paused",
      pauseReason: "out_of_office",
    });

    // Still away: nothing goes to Ben.
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(1);

    // Back: Ben gets his follow-up (the last step), and neither reply holds him again.
    pastTheirReturn();
    await laterCheck(ben);
    expect(sentTo(ben)).toBe(2);
    expect(await enrollmentNow(ben)).toMatchObject({ status: "completed" });
  });
});
