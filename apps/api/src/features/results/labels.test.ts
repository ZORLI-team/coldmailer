// CR-220: which label an enrolment's results show, and what correcting it leaves.
import { newId } from "@ce/core/ids";
import { eq, resultEnrollments } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  enrolledInCampaign,
  replyTriaged,
  stepSent,
  useRecordedWorkflows,
  useResultsClock,
  useReview,
} from "./fixtures/results.ts";

useReview();
useRecordedWorkflows();
useResultsClock();

describe("the label results show", () => {
  it("CR-220 automatic mail after an answer keeps its label, and correcting the answer finds it", async () => {
    const setUp = await enrolledInCampaign();
    const threadId = newId("thr");
    await stepSent(setUp.workspaceId, { ...setUp, position: 1, threadId });
    const reply = { ...setUp, threadId };
    const answer = await replyTriaged(setUp.workspaceId, { ...reply, intent: "interested" });
    await replyTriaged(setUp.workspaceId, { ...reply, intent: "out_of_office" });
    const outcome = async () =>
      (
        await db()
          .forWorkspace(setUp.workspaceId)
          .select(resultEnrollments, { where: eq(resultEnrollments.threadId, threadId) })
      )[0];
    expect(await outcome()).toMatchObject({ intent: "interested", labelMessageId: answer });
    await replyTriaged(setUp.workspaceId, {
      ...reply,
      intent: "not_interested",
      messageId: answer,
    });
    expect(await outcome()).toMatchObject({
      replied: true,
      positive: false,
      intent: "not_interested",
    });
  });
});
