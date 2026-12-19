/**
 * A person moves a rejected company back (AC-F038-3): it is accepted, with
 * `source` `person`, who moved it and when, and keeps the reason and score
 * it was rejected with. The change and `company.scored` commit together;
 * a company that is not rejected is refused (`fit.not_rejected`).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { FIT_ERRORS } from "./errors.ts";
import { companyScored } from "./events.ts";
import { fitOf, moveBackQuery, rejectedFitOf, type FitRow } from "./store.ts";

export interface MoveBackInput {
  readonly workspaceId: Id<"ws">;
  readonly companyId: string;
  /** The persona whose rejection is undone; the latest rejection when left out (CR-139). */
  readonly personaId?: string | undefined;
  /** BuildBase user id of the person moving it back. */
  readonly actor: string;
  readonly correlationId: string;
}

export async function moveBack(
  runtime: EventRuntime,
  input: MoveBackInput,
  logger: Logger,
): Promise<FitRow> {
  const workspace = runtime.db.forWorkspace(input.workspaceId);
  const row =
    (await rejectedFitOf(workspace, input.companyId, input.personaId)) ??
    (await fitOf(workspace, input.companyId, input.personaId));
  if (row === null) throw new AppError(FIT_ERRORS.notFound);
  if (row.status !== "rejected")
    throw new AppError(FIT_ERRORS.notRejected, { details: { status: row.status } });
  const now = runtime.now();
  const moved: FitRow = {
    ...row,
    status: "accepted",
    source: "person",
    movedBackBy: input.actor,
    movedBackAt: now,
  };
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(moveBackQuery(workspace, row, input.actor, now)),
    [
      companyScored(
        { ...runtime, actor: input.actor, correlationId: input.correlationId },
        input.workspaceId,
        { ...moved, status: "accepted", runId: null },
      ),
    ],
    logger,
  );
  logger.info("fit moved back", { companyId: input.companyId });
  return moved;
}
