/**
 * Taking back what was approved automatically and has not been sent
 * (CR-241), a few at a time: the person's own request takes the first ones
 * at once, and the every-minute job the rest.
 */
import { AUTO_APPROVE_BATCH_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  angleReviews,
  autoApprovalRules,
  countAll,
  desc,
  enrollments,
  eq,
  inArray,
  type ScopedRepository,
} from "@ce/db";
import type { EventRuntime } from "../../../events/runtime.ts";
import type { SequenceRuns } from "../../sequences/runs.ts";
import { LIVE_STATUSES } from "../../sequences/store.ts";
import { takeBack, unsent } from "../groups/undo.ts";
import type { RulesRow } from "./rules.ts";

/** Automatic approvals whose enrolment has sent nothing yet. */
const waitingToSend = (workspace: ScopedRepository) =>
  and(
    eq(angleReviews.automatic, true),
    workspace.exists(
      enrollments,
      and(
        eq(enrollments.id, angleReviews.enrollmentId),
        inArray(enrollments.status, LIVE_STATUSES),
        eq(enrollments.stepsSent, 0),
      ),
    ),
  );

export async function countUnsent(workspace: ScopedRepository): Promise<number> {
  const [row] = await workspace.aggregate(
    angleReviews,
    { emails: countAll },
    { where: waitingToSend(workspace), groupBy: [] },
  );
  return row?.emails ?? 0;
}

interface TakingBack {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly runs: SequenceRuns;
  readonly correlationId: string;
}

/** Takes the next ones back, and notes when none is left. */
export async function takeBackSome(
  { runtime, logger, runs, correlationId }: TakingBack,
  rules: RulesRow,
): Promise<void> {
  const { db } = runtime;
  const workspaceId = rules.rulesWorkspaceId as Id<"ws">;
  const workspace = db.forWorkspace(workspaceId);
  const reviews = await workspace.select(angleReviews, {
    where: waitingToSend(workspace),
    orderBy: [desc(angleReviews.reviewedAt)],
    limit: AUTO_APPROVE_BATCH_SIZE,
  });
  const cause = { correlationId, causationId: null, actor: rules.changedBy };
  let taken = 0;
  // One whose email is on its way right now is left: it counts as sent.
  for (const approval of await unsent(workspace, reviews)) {
    const stopped = await takeBack({ runtime, logger, cause }, workspace, approval);
    if (stopped === null) continue;
    taken += 1;
    await runs.wake(stopped.id as Id<"enr">);
  }
  const more = taken > 0 && reviews.length === AUTO_APPROVE_BATCH_SIZE;
  if (!more)
    await db.batch([
      db
        .forInstance()
        .update(
          autoApprovalRules,
          { takingBack: false, dueAt: null },
          and(
            eq(autoApprovalRules.rulesWorkspaceId, workspaceId),
            eq(autoApprovalRules.version, rules.version),
          ),
        ),
    ]);
  logger.info("automatic approvals taken back", { taken, more });
}
