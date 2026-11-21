/**
 * A person's call on a calibration sample company (AC-F041-2): fit or not
 * a fit, against the persona version the sample was researched for. The
 * mark (one per persona and company; a new one replaces it) and
 * `calibration.marked` commit together; the proposals handler turns the
 * marks into proposed persona changes.
 */
import { AppError } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import { and, calibrationMarks, calibrations, eq, type ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { REVIEW_ERRORS } from "../errors.ts";
import { calibrationMarked, type CalibrationMark } from "../events.ts";
import type { CalibrationRow } from "./start.ts";

export async function calibrationOf(
  workspace: ScopedRepository,
  personaId: string,
): Promise<CalibrationRow | null> {
  const [row] = await workspace.select(calibrations, {
    where: eq(calibrations.personaId, personaId),
    limit: 1,
  });
  return row ?? null;
}

export interface MarkContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly correlationId: string;
}

export async function markCompany(
  context: MarkContext,
  member: PersonaViewer,
  input: { readonly personaId: string; readonly companyId: string; readonly mark: CalibrationMark },
) {
  const { runtime, logger } = context;
  await personaDefinition(runtime.db, member, input.personaId);
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const calibration = await calibrationOf(workspace, input.personaId);
  if (calibration === null || !calibration.companyIds.includes(input.companyId))
    throw new AppError(REVIEW_ERRORS.notInSample);
  const now = runtime.now();
  const fields = {
    personaId: input.personaId,
    companyId: input.companyId,
    personaVersion: calibration.personaVersion,
    mark: input.mark,
    markedBy: member.userId,
    markedAt: now,
  };
  const uow = workspace
    .unitOfWork()
    .add(
      workspace.delete(
        calibrationMarks,
        and(
          eq(calibrationMarks.personaId, input.personaId),
          eq(calibrationMarks.companyId, input.companyId),
        ),
      ),
    )
    .add(workspace.insert(calibrationMarks, fields));
  const events = { ...runtime, actor: member.userId, correlationId: context.correlationId };
  await commitAndDispatch(
    runtime,
    uow,
    [calibrationMarked(events, member.workspaceId, fields)],
    logger,
  );
  logger.info("calibration company marked", { companyId: input.companyId, mark: input.mark });
}
