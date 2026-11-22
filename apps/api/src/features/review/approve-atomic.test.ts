// CR-123 FLOW-9: approving enrols and records the decision in one batch, so
// an enrolment never stands without its decision; two approvals at once give
// one enrolment and one decision; an enrolment whose Workflow did not start
// leaves no decision, so the person may approve again.
import { angleReviews, enrollments, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  eventsOf,
  mailboxFor,
  send,
  sequenceFor,
  sequenceRuns,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

async function approvalOf() {
  const setUp = await waitingAngle();
  const body = {
    runId: setUp.runId,
    sequenceId: await sequenceFor(setUp.as),
    mailboxId: await mailboxFor(setUp.as),
  };
  const approve = () => send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, body);
  return { setUp, approve };
}

describe("approving a researched contact", () => {
  it("CR-123 FLOW-9 two approvals at once enrol once and record one decision", async () => {
    const { setUp, approve } = await approvalOf();
    const answers = await Promise.all([approve(), approve()]);
    expect(answers.some((answer) => answer.status === 200)).toBe(true);
    for (const refused of answers.filter((answer) => answer.status !== 200))
      expect(await refused.json()).toMatchObject({ error: { code: "review.already_reviewed" } });
    const workspace = db().forWorkspace(setUp.workspaceId);
    const live = await workspace.select(enrollments, {
      where: eq(enrollments.contactId, setUp.contactId),
    });
    expect(live).toHaveLength(1);
    const reviews = await workspace.select(angleReviews, {
      where: eq(angleReviews.contactId, setUp.contactId),
    });
    expect(reviews.map((review) => review.enrollmentId)).toEqual([live[0]?.id]);
    expect(await eventsOf(setUp.workspaceId, "angle.approved")).toHaveLength(1);
  });

  it("CR-123 FLOW-9 an enrolment whose Workflow did not start leaves no decision, and approving again works", async () => {
    const { setUp, approve } = await approvalOf();
    sequenceRuns.failing = true;
    try {
      expect((await approve()).status).toBe(503);
    } finally {
      sequenceRuns.failing = false;
    }
    const workspace = db().forWorkspace(setUp.workspaceId);
    expect(
      await workspace.select(angleReviews, { where: eq(angleReviews.contactId, setUp.contactId) }),
    ).toEqual([]);
    const again = await approve();
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ decision: "approved" });
  });
});
