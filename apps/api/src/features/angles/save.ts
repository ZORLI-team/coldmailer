/**
 * Saving a written first email (F-040): its row and `angle.drafted` in one
 * batch, whether the model or an agent of the workspace wrote it (CR-185).
 */
import type { Id } from "@ce/core/ids";
import type { ScopedQuery, ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { failedChecks } from "./check/checker.ts";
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
import type { AngleWriting } from "./write.ts";

export interface SavedFor {
  readonly workspaceId: Id<"ws">;
  readonly actor: string | null;
  readonly correlationId: string;
}

export interface WrittenAngle {
  readonly base: AngleBase;
  readonly writing: AngleWriting;
  /** What wrote it, when that is not the built-in AI's prompt. */
  readonly promptVersion?: string | undefined;
}

type Write = (workspace: ScopedRepository, fields: AngleFields) => ScopedQuery<unknown>;

/** Inserts the row, or writes it with `write` in place of an earlier one. */
export async function saveAngle(
  { runtime, logger }: PlanContext,
  { workspaceId, actor, correlationId }: SavedFor,
  { base, writing, promptVersion }: WrittenAngle,
  write: Write = insertAngleQuery,
): Promise<AngleOutcome> {
  const workspace = runtime.db.forWorkspace(workspaceId);
  const fields = angleFieldsOf(base, writing, runtime.now(), promptVersion);
  const outcome = outcomeOf(writing);
  const attemptChecks = writing.attempts.map(({ reading }) => failedChecks(reading.failures));
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(write(workspace, fields)),
    [
      angleDrafted({ ...runtime, actor, correlationId }, workspaceId, {
        ...base,
        ...outcome,
        attempts: fields.attempts,
        failedChecks: outcome.checks,
        attemptChecks,
      }),
    ],
    logger,
  );
  logger.info("angle written", {
    runId: base.runId,
    contactId: base.contactId,
    status: outcome.status,
    attempts: fields.attempts,
    attemptChecks,
  });
  return outcome;
}
