// CR-222: a group of first emails can be stopped while it is being approved,
// stops itself when its campaign takes no email, and goes on when the
// rejection that stopped it is undone.
import { EMAIL_GROUP_SAMPLE } from "@ce/core/constants";
import { campaigns, eq } from "@ce/db";
import { expect, it } from "vitest";
import { db, send, useReview } from "../fixtures/review.ts";
import {
  approve,
  campaignWith,
  doTo,
  enrolledIn,
  readGroup,
  readSample,
  started,
  work,
} from "../fixtures/groups.ts";
import { useRecordedWorkflows } from "../fixtures/review.ts";

useReview();
useRecordedWorkflows();

/** A group whose sample is approved, so that one email is left for the group. */
async function readOnce() {
  const each = await campaignWith(EMAIL_GROUP_SAMPLE + 1);
  const group = await started(each);
  await readSample(each, group);
  expect((await doTo(each.as, group.id, "approve")).status).toBe(202);
  return { each, group };
}

it("CR-222 a person stops a group that is being approved, and no more emails go", async () => {
  const { each, group } = await readOnce();
  expect((await doTo(each.as, group.id, "stop", { note: "Wrong price." })).status).toBe(200);
  await work(each);
  expect(await readGroup(each.as, group.id)).toMatchObject({
    status: "stopped",
    stopReason: "by_person",
    counts: { approvedTogether: 0, rest: 1 },
  });
});

it("CR-222 a campaign that takes no email stops its group, and the emails stay in it", async () => {
  const { each, group } = await readOnce();
  await db()
    .forWorkspace(each.workspaceId)
    .update(campaigns, { status: "archived" }, eq(campaigns.id, each.campaign.id));
  await work(each);
  expect(await readGroup(each.as, group.id)).toMatchObject({
    status: "stopped",
    stopReason: "campaign",
    counts: { left: 0, rest: 1 },
  });
});

it("CR-222 undoing the rejection that stopped a group lets it go on", async () => {
  const each = await campaignWith(3);
  const group = await started(each);
  const [first, second] = group.sample;
  if (first === undefined || second === undefined) throw new Error("no sample");
  const { contactId, runId } = second;
  const path = `/v1/review/${contactId}/reject`;
  await send("POST", path, each.as, { runId, reason: "wrong_person" });
  expect((await readGroup(each.as, group.id)).status).toBe("stopped");
  await send("POST", `${path}/undo`, each.as, { runId });
  expect(await readGroup(each.as, group.id)).toMatchObject({ status: "reading", stopReason: null });
  expect((await approve(each, first)).status).toBe(200);
  expect(await enrolledIn(each.workspaceId, [first.contactId])).toHaveLength(1);
});
