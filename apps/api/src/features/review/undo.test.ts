// CR-123 (UI-11): the person who rejected a contact in Review may undo it
// within REVIEW_UNDO_SECONDS; the contact is back in the queue and
// `angle.rejection_undone` is recorded. Later, or for someone else's
// rejection, it is refused. Undoing needs drafts.approve.
import { REVIEW_UNDO_SECONDS } from "@ce/core/constants";
import { angleReviews } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  eventsOf,
  member,
  send,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

interface Queue {
  items: { contactId: string }[];
}

async function rejected() {
  const setUp = await waitingAngle();
  const response = await send("POST", `/v1/review/${setUp.contactId}/reject`, setUp.as, {
    runId: setUp.runId,
    reason: "not_a_fit",
  });
  expect(response.status).toBe(200);
  return setUp;
}

const undoPath = (contactId: string) => `/v1/review/${contactId}/reject/undo`;

describe("undoing a rejection", () => {
  it("CR-123 UI-11 the reviewer undoes a rejection within the window and the contact is back in the queue", async () => {
    const setUp = await rejected();
    clock.advance((REVIEW_UNDO_SECONDS - 1) * 1000);
    const undone = await send("POST", undoPath(setUp.contactId), setUp.as, {
      runId: setUp.runId,
    });
    expect(undone.status).toBe(200);
    expect(await undone.json()).toEqual({ contactId: setUp.contactId, runId: setUp.runId });
    const reviews = await db().forWorkspace(setUp.workspaceId).select(angleReviews);
    expect(reviews).toEqual([]);
    const queue = await (await send("GET", "/v1/review", setUp.as)).json<Queue>();
    expect(queue.items.map((item) => item.contactId)).toEqual([setUp.contactId]);
    expect(await eventsOf(setUp.workspaceId, "angle.rejection_undone")).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ reason: "not_a_fit", runId: setUp.runId }) as unknown,
      }),
    ]);
    const again = await send("POST", undoPath(setUp.contactId), setUp.as, { runId: setUp.runId });
    expect(again.status).toBe(404);
  });

  it("CR-123 UI-11 an undo after the window, or by someone else, is refused and the rejection stays", async () => {
    const setUp = await rejected();
    const colleague = member(setUp.workspaceId);
    const theirs = await send("POST", undoPath(setUp.contactId), colleague, {
      runId: setUp.runId,
    });
    expect(theirs.status).toBe(409);
    expect(await theirs.json()).toMatchObject({ error: { code: "review.undo_expired" } });
    clock.advance(REVIEW_UNDO_SECONDS * 1000 + 1);
    const late = await send("POST", undoPath(setUp.contactId), setUp.as, { runId: setUp.runId });
    expect(late.status).toBe(409);
    const reviews = await db().forWorkspace(setUp.workspaceId).select(angleReviews);
    expect(reviews.map((review) => review.decision)).toEqual(["rejected"]);
    expect(await eventsOf(setUp.workspaceId, "angle.rejection_undone")).toEqual([]);
  });

  it("CR-123 CL-SEC-01 undoing needs drafts.approve, and an angle never rejected is not found", async () => {
    const setUp = await waitingAngle();
    const never = await send("POST", undoPath(setUp.contactId), setUp.as, { runId: setUp.runId });
    expect(never.status).toBe(404);
    const deciding = { ...setUp.as, deny: "drafts.approve" as const };
    const refused = await send("POST", undoPath(setUp.contactId), deciding, {
      runId: setUp.runId,
    });
    expect(refused.status).toBe(403);
  });
});
