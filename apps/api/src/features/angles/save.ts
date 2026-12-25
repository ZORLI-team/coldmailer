/**
 * Saving a written first email (F-040): its row and `angle.drafted` in one
 * batch.
 */
import type { Id } from "@ce/core/ids";
import type { ScopedQuery, ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { WrittenAnswer } from "./answer.ts";
import { angleDrafted } from "./events.ts";
import type { PlanContext } from "./plan.ts";
import {
  angleFieldsOf,
  insertAngleQuery,
  outcomeOf,
  type AngleBase,
  type AngleFields,
  type AngleOutcome,
} from "./store.ts";

export interface SavedFor {
  readonly workspaceId: Id<"ws">;
  readonly actor: string | null;
  readonly correlationId: string;
}

export interface WrittenAngle {
  readonly base: AngleBase;
  readonly written: WrittenAnswer;
}

type Write = (workspace: ScopedRepository, fields: AngleFields) => ScopedQuery<unknown>;

/** Inserts the row, or writes it with `write` in place of an earlier one. */
export async function saveAngle(
  { runtime, logger }: PlanContext,
  { workspaceId, actor, correlationId }: SavedFor,
  { base, written }: WrittenAngle,
  write: Write = insertAngleQuery,
): Promise<AngleOutcome> {
  const workspace = runtime.db.forWorkspace(workspaceId);
  const fields = angleFieldsOf(base, written, runtime.now());
  const outcome = outcomeOf(written.reading);
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(write(workspace, fields)),
    [
      angleDrafted({ ...runtime, actor, correlationId }, workspaceId, {
        ...base,
        ...outcome,
        attempts: fields.attempts,
        failedChecks: outcome.checks,
        attemptChecks: [outcome.checks],
      }),
    ],
    logger,
  );
  logger.info("angle written", {
    runId: base.runId,
    contactId: base.contactId,
    status: outcome.status,
    failedChecks: outcome.checks,
  });
  return outcome;
}
