// CR-139: approving takes only what the review list offers: an angle from
// the run that scored its company, while the company still fits.
import { eq, fitScores } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  mailboxFor,
  send,
  sequenceFor,
  useRecordedWorkflows,
  useReview,
  waitingAngle,
} from "./fixtures/review.ts";

useReview();
useRecordedWorkflows();

describe("approving a stale angle", () => {
  it("CR-139 refuses an angle whose company no longer fits, or that an older run wrote", async () => {
    const setUp = await waitingAngle();
    const body = {
      runId: setUp.runId,
      sequenceId: await sequenceFor(setUp.as),
      mailboxId: await mailboxFor(setUp.as),
    };
    const path = `/v1/review/${setUp.contactId}/approve`;
    const data = db();
    const scope = data.forWorkspace(setUp.workspaceId);
    await data.batch([
      scope.update(fitScores, { status: "rejected" }, eq(fitScores.runId, setUp.runId)),
    ]);
    const rejected = await send("POST", path, setUp.as, body);
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toMatchObject({ error: { code: "review.angle_stale" } });
    await data.batch([
      scope.update(
        fitScores,
        { status: "accepted", runId: "cor_newer" },
        eq(fitScores.runId, setUp.runId),
      ),
    ]);
    const older = await send("POST", path, setUp.as, body);
    expect(older.status).toBe(409);
  });
});
