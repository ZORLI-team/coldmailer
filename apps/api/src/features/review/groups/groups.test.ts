// CR-185: first emails that passed every check are approved in a group by
// reading a sample: the product picks it, one rejection stops everything
// that nobody read, and each email of the rest goes through its own approval.
import { EMAIL_GROUP_BATCH_SIZE, EMAIL_GROUP_SAMPLE } from "@ce/core/constants";
import { angleReviews, angles, contactEmails, eq, fitScores, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import { member } from "../fixtures/review.ts";
import {
  addEmail,
  approve,
  campaignWith,
  doTo,
  enrolledIn,
  groupsOf,
  readGroup,
  readSample,
  startBody,
  started,
  work,
  WRITTEN_WITH,
} from "../fixtures/groups.ts";
import { db, eventsOf, send, SLOTS, useRecordedWorkflows, useReview } from "../fixtures/review.ts";

useReview();
useRecordedWorkflows();

const codeOf = async (response: Response) =>
  (await response.json<{ error: { code: string } }>()).error.code;

const REST = 12;

describe("a group of first emails", () => {
  it("CR-185 takes only emails that passed every check, and picks the sample itself", async () => {
    const each = await campaignWith(EMAIL_GROUP_SAMPLE + 3);
    const flagged = await addEmail(each, { status: "flagged" });
    const noAddress = await addEmail(each, { email: null });
    // CR-250: an address that is only an agent's word is read by a person.
    await addEmail(each, { foundWith: "Hunter" });
    const other = await addEmail(each, { writtenWith: "write_first_email.v2" });
    expect((await groupsOf(each.as)).possible).toEqual([
      {
        campaignId: each.campaign.id,
        campaignName: "Agency finance leads",
        writtenWith: WRITTEN_WITH,
        emails: EMAIL_GROUP_SAMPLE + 3,
      },
    ]);
    const group = await started(each);
    expect(group).toMatchObject({
      status: "reading",
      emails: EMAIL_GROUP_SAMPLE + 3,
      counts: { toRead: EMAIL_GROUP_SAMPLE, read: 0, rest: 3 },
      mayApproveRest: false,
    });
    const picked = group.sample.map(({ contactId }) => contactId);
    for (const contactId of [flagged, noAddress, other]) expect(picked).not.toContain(contactId);
    // Asked again, it is the same group: nobody draws another sample.
    expect((await started(each)).id).toBe(group.id);
    expect((await readGroup(each.as, group.id)).sample.map(({ contactId }) => contactId)).toEqual(
      picked,
    );
  });

  it("CR-185 the rest is approved after the whole sample is, a few at a time, each by its own approval", async () => {
    const each = await campaignWith(EMAIL_GROUP_SAMPLE + REST);
    const group = await started(each);
    expect(await codeOf(await doTo(each.as, group.id, "approve"))).toBe(
      "email_group.sample_unread",
    );
    await readSample(each, group);
    expect(await readGroup(each.as, group.id)).toMatchObject({
      counts: { toRead: 0, read: EMAIL_GROUP_SAMPLE, rest: REST },
      mayApproveRest: true,
    });
    const answered = await doTo(each.as, group.id, "approve");
    expect(answered.status).toBe(202);
    expect(await work(each)).toBe(Math.ceil(REST / EMAIL_GROUP_BATCH_SIZE));
    expect(await readGroup(each.as, group.id)).toMatchObject({
      status: "approved",
      decidedBy: each.as.userId,
      counts: {
        read: EMAIL_GROUP_SAMPLE,
        rest: 0,
        approvedTogether: REST,
        unsent: EMAIL_GROUP_SAMPLE + REST,
      },
      mayUndo: true,
    });
    // Which were read and which were not is on record.
    const reviews = await db().forWorkspace(each.workspaceId).select(angleReviews);
    expect(reviews.filter(({ groupId }) => groupId === group.id)).toHaveLength(REST);
    expect(reviews.filter(({ groupId }) => groupId === null)).toHaveLength(EMAIL_GROUP_SAMPLE);
    expect(await eventsOf(each.workspaceId, "enrollment.started")).toHaveLength(
      EMAIL_GROUP_SAMPLE + REST,
    );
    expect(await eventsOf(each.workspaceId, "email_group.changed")).toHaveLength(3);
    expect(await codeOf(await doTo(each.as, group.id, "approve"))).toBe("email_group.wrong_state");
  });

  it("CR-185 one rejection stops it; what was approved stays approved", async () => {
    const each = await campaignWith(4);
    const group = await started(each);
    const [first, second] = group.sample;
    if (first === undefined || second === undefined) throw new Error("no sample");
    expect((await approve(each, first)).status).toBe(200);
    const rejected = await send("POST", `/v1/review/${second.contactId}/reject`, each.as, {
      runId: second.runId,
      reason: "wrong_person",
    });
    expect(rejected.status).toBe(200);
    expect(await readGroup(each.as, group.id)).toMatchObject({
      status: "stopped",
      stopReason: "rejected",
      counts: { read: 1, toRead: 2 },
      mayApproveRest: false,
    });
    expect(await codeOf(await doTo(each.as, group.id, "approve"))).toBe("email_group.wrong_state");
    expect(await enrolledIn(each.workspaceId, [first.contactId])).toHaveLength(1);
  });

  it("CR-185 a change made while reading needs an answer: only there, or for all", async () => {
    const each = await campaignWith(EMAIL_GROUP_SAMPLE + 1);
    const group = await started(each);
    const [first] = group.sample;
    if (first === undefined) throw new Error("no sample");
    const slots = { ...SLOTS, ask: "Is that worth a short call?" };
    expect((await approve(each, first, { slots })).status).toBe(200);
    await readSample(each, await readGroup(each.as, group.id));
    expect((await readGroup(each.as, group.id)).counts.edited).toBe(1);
    expect(await codeOf(await doTo(each.as, group.id, "approve"))).toBe(
      "email_group.edits_unanswered",
    );
    expect((await doTo(each.as, group.id, "approve", { editsOnlyThere: true })).status).toBe(202);
    await work(each);
    expect((await readGroup(each.as, group.id)).status).toBe("approved");
  });
});

describe("a group with nothing left to approve together", () => {
  it("CR-185 ends when its last email is approved, or when it is left empty, and a new one may start", async () => {
    const each = await campaignWith(2);
    const group = await started(each);
    await readSample(each, group);
    expect(await readGroup(each.as, group.id)).toMatchObject({
      status: "approved",
      counts: { read: 2, rest: 0 },
      mayUndo: true,
    });
    for (let at = 0; at < 2; at += 1) await addEmail(each);
    const next = await started(each);
    expect(next.id).not.toBe(group.id);
    expect((await started(each)).id).toBe(next.id);
    // Written again elsewhere, so nothing in it waits any more.
    await db()
      .forWorkspace(each.workspaceId)
      .update(angles, { writtenAt: 1 }, eq(angles.contactId, next.sample[0]?.contactId ?? ""));
    const [, last] = next.sample;
    if (last === undefined) throw new Error("no sample");
    expect((await approve(each, last)).status).toBe(200);
    expect((await readGroup(each.as, next.id)).status).toBe("approved");
  });
});

describe("an email that leaves its group", () => {
  it("CR-185 written again or no longer fitting, it needs its own approval, and the sample fills up", async () => {
    const each = await campaignWith(EMAIL_GROUP_SAMPLE + 2);
    const group = await started(each);
    const [changed, unfit] = group.sample;
    if (changed === undefined || unfit === undefined) throw new Error("no sample");
    const workspace = db().forWorkspace(each.workspaceId);
    await workspace.update(angles, { writtenAt: 1 }, eq(angles.contactId, changed.contactId));
    await workspace.update(fitScores, { status: "rejected" }, eq(fitScores.runId, unfit.runId));
    const now = await readGroup(each.as, group.id);
    expect(now.left.map(({ contactId, why }) => [contactId, why]).toSorted()).toEqual(
      [changed, unfit].map(({ contactId }) => [contactId, "changed"]).toSorted(),
    );
    expect(now.counts).toMatchObject({ toRead: EMAIL_GROUP_SAMPLE, rest: 0, left: 2 });
  });

  it("CR-185 one that may not be written to leaves, read or not, and says why", async () => {
    const each = await campaignWith(EMAIL_GROUP_SAMPLE + 2);
    const group = await started(each);
    const [first] = group.sample;
    if (first === undefined) throw new Error("no sample");
    const workspace = db().forWorkspace(each.workspaceId);
    const block = (contactId: string) =>
      workspace.update(
        contactEmails,
        { status: "invalid", reason: "no_mx" },
        eq(contactEmails.contactId, contactId),
      );
    await block(first.contactId);
    expect(await codeOf(await approve(each, first))).toBe("review.not_enrollable");
    const now = await readGroup(each.as, group.id);
    expect(now).toMatchObject({ status: "reading", counts: { toRead: EMAIL_GROUP_SAMPLE } });
    expect(now.left).toMatchObject([{ contactId: first.contactId, why: "review.not_enrollable" }]);
    await readSample(each, now);
    const sampled = new Set([...now.sample, first].map(({ contactId }) => contactId));
    const [unread] = (
      await workspace.select(angles, { where: eq(angles.promptVersion, WRITTEN_WITH) })
    ).filter(({ contactId }) => !sampled.has(contactId));
    await block(unread?.contactId ?? "");
    await doTo(each.as, group.id, "approve");
    await work(each);
    expect(await readGroup(each.as, group.id)).toMatchObject({
      status: "approved",
      counts: { approvedTogether: 0, left: 2 },
    });
    expect(await enrolledIn(each.workspaceId, [unread?.contactId ?? ""])).toEqual([]);
  });
});

describe("who may group first emails", () => {
  it("CR-185 deciding needs drafts.approve, a group needs two emails, and a private persona's stay private", async () => {
    const each = await campaignWith(1);
    const alone = await send("POST", "/v1/email-groups", each.as, startBody(each));
    expect(await codeOf(alone)).toBe("email_group.too_few");
    await addEmail(each);
    const deny = { ...each.as, deny: "drafts.approve" as const };
    expect((await send("POST", "/v1/email-groups", deny, startBody(each))).status).toBe(403);
    const group = await started(each);
    const colleague = member(each.workspaceId);
    expect((await readGroup(colleague, group.id)).id).toBe(group.id);
    await db()
      .forWorkspace(each.workspaceId)
      .update(
        resourceScopes,
        { scope: "personal" },
        eq(resourceScopes.resourceId, each.persona.id),
      );
    const hidden = await send("GET", `/v1/email-groups/${group.id}`, colleague);
    expect(await codeOf(hidden)).toBe("email_group.not_found");
    expect(await groupsOf(colleague)).toEqual({ possible: [], groups: [] });
  });
});
