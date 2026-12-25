// CR-185: after a group of first emails is stopped or approved: its emails
// go back to the agents with the person's reason and wait for a new sample,
// or its approvals are taken back while they are not sent.
import { EMAIL_GROUP_BATCH_SIZE, EMAIL_GROUP_SAMPLE } from "@ce/core/constants";
import { and, angles, eq, tasks } from "@ce/db";
import { describe, expect, it } from "vitest";
import { switchOff, switchOn } from "../../tasks/fixtures/tasks-api.ts";
import { handlerDeps } from "../../sequences/fixtures/sequences.ts";
import {
  approve,
  campaignWith,
  doTo,
  enrolledIn,
  groupsOf,
  readGroup,
  readSample,
  sentFor,
  started,
  work,
  type Campaigning,
} from "../fixtures/groups.ts";
import { db, eventsOf, send, useRecordedWorkflows, useReview } from "../fixtures/review.ts";

useReview();
useRecordedWorkflows();

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;
const NOTE = "Too long. Get to the question sooner.";

/** Emails of a group, all approved: the sample read, any others with it. */
async function approved(emails: number) {
  const each = await campaignWith(emails);
  const group = await started(each);
  await readSample(each, group);
  if (emails > group.sample.length) {
    expect((await doTo(each.as, group.id, "approve")).status).toBe(202);
    await work(each);
  }
  expect((await readGroup(each.as, group.id)).status).toBe("approved");
  return { each, group };
}

const inQueue = async ({ as }: Campaigning) => {
  const queue = await (
    await send("GET", "/v1/review", as)
  ).json<{ items: { contactId: string }[] }>();
  return queue.items.map(({ contactId }) => contactId);
};

describe("a stopped group", () => {
  it("CR-185 goes back to the agents with the reason, one task for each email, and waits out of sight", async () => {
    const each = await campaignWith(3);
    const group = await started(each);
    const [read, ...others] = group.sample;
    if (read === undefined) throw new Error("no sample");
    await approve(each, read);
    expect((await doTo(each.as, group.id, "stop", { note: NOTE })).status).toBe(200);
    // Nobody would write them with the task type switched off.
    await switchOff(each.as, "write_first_email");
    expect(await codeOf(await doTo(each.as, group.id, "send-back", { note: NOTE }))).toBe(
      "email_group.no_agents",
    );
    await switchOn(each.as, "write_first_email");
    expect((await readGroup(each.as, group.id)).maySendBack).toBe(true);
    const sent = await doTo(each.as, group.id, "send-back", { note: NOTE });
    expect(await sent.json()).toMatchObject({ status: "sent_back", note: NOTE });
    const repository = db().forWorkspace(each.workspaceId);
    const rows = await repository.select(tasks);
    expect(rows.map(({ contactId }) => contactId).toSorted()).toEqual(
      others.map(({ contactId }) => contactId).toSorted(),
    );
    for (const { details, status } of rows) {
      expect(status).toBe("open");
      expect(details).toContain(NOTE);
    }
    const [again] = others;
    if (again === undefined) throw new Error("no other email");
    expect(await inQueue(each)).not.toContain(again.contactId);
    expect(await codeOf(await approve(each, again))).toBe("review.being_rewritten");

    // Written again, they can be grouped again, with a sample of their own.
    await repository.update(tasks, { status: "done" }, eq(tasks.status, "open"));
    await repository.update(
      angles,
      { writtenAt: 2 },
      and(eq(angles.contactId, again.contactId), eq(angles.runId, again.runId)),
    );
    expect((await groupsOf(each.as)).possible).toMatchObject([{ emails: 2 }]);
    expect((await started(each)).id).not.toBe(group.id);
  });
});

describe("taking a group's approvals back", () => {
  it("CR-185 returns every email that is not sent to Review, a few at a time, and it can be approved again", async () => {
    const emails = EMAIL_GROUP_BATCH_SIZE + 1;
    const { each, group } = await approved(emails);
    const contactIds = group.sample.map(({ contactId }) => contactId);
    const [gone] = await enrolledIn(each.workspaceId, contactIds);
    if (gone === undefined) throw new Error("nobody was enrolled");
    // On its way already, though its enrolment has not recorded it.
    await sentFor(each, gone.id);
    expect((await readGroup(each.as, group.id)).counts.unsent).toBe(emails - 1);
    expect((await doTo(each.as, group.id, "undo")).status).toBe(202);
    const deps = handlerDeps();
    await work(each, deps);
    expect(await readGroup(each.as, group.id)).toMatchObject({
      status: "undone",
      counts: { read: 1, unsent: 0 },
    });
    expect(deps.runs$.woken).toHaveLength(emails - 1);
    const live = (await enrolledIn(each.workspaceId, contactIds)).filter(
      ({ status }) => status === "active",
    );
    expect(live.map(({ id }) => id)).toEqual([gone.id]);
    expect(await eventsOf(each.workspaceId, "angle.approval_undone")).toHaveLength(emails - 1);
    const back = (await inQueue(each)).filter((contactId) =>
      contactIds.includes(contactId as never),
    );
    expect(back).toHaveLength(emails - 1);
    const email = group.sample.find(({ contactId }) => contactId === back[0]);
    if (email === undefined) throw new Error("not in the sample");
    expect((await approve(each, email)).status).toBe(200);
  });

  it("CR-185 takes back the ones nobody read too", async () => {
    const { each, group } = await approved(EMAIL_GROUP_SAMPLE + 1);
    const waiting = (await inQueue(each)).length;
    expect((await doTo(each.as, group.id, "undo")).status).toBe(202);
    await work(each);
    expect(await readGroup(each.as, group.id)).toMatchObject({ status: "undone" });
    expect(await inQueue(each)).toHaveLength(waiting + EMAIL_GROUP_SAMPLE + 1);
  });

  it("CR-185 an email that went out as it was taken back is never sent twice", async () => {
    const { each, group } = await approved(2);
    await doTo(each.as, group.id, "undo");
    await work(each);
    const [email] = group.sample;
    if (email === undefined) throw new Error("no sample");
    const [stopped] = await enrolledIn(each.workspaceId, [email.contactId]);
    await sentFor(each, stopped?.id ?? "");
    expect(await codeOf(await approve(each, email))).toBe("review.already_emailing");
  });
});
