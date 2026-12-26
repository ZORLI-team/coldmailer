/**
 * Calibration (AC-F041-2, docs/REFERENCE.md onboarding step 7): before
 * full runs, research CALIBRATION_SAMPLE_SIZE of the workspace's companies
 * for the persona's current version, so a person can mark each a fit or
 * not. Companies never researched come first (newest first), then ones
 * researched before; a company with a run going is left out, and so is one
 * a sequence is emailing someone at (CR-177), even if the sample is then
 * smaller. Archived and do-not-contact companies are left out (CR-222). Each company
 * is researched by `startResearch`; one whose run started meanwhile is
 * left out of the sample. The persona's calibration row is rewritten with the sample;
 * marks from earlier samples stay as feedback.
 */
import { CALIBRATION_SAMPLE_SIZE } from "@ce/core/constants";
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  calibrations,
  companies,
  desc,
  dncDomains,
  eq,
  inArray,
  isNull,
  not,
  notInArray,
  researchBriefs,
  type Row,
} from "@ce/db";
import {
  RESEARCH_ERRORS,
  startResearch,
  type ResearchStarter,
} from "../../../workflows/research/index.ts";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { REVIEW_ERRORS } from "../errors.ts";
import { companyBeingEmailed } from "../live.ts";

export type CalibrationRow = Row<typeof calibrations>;

async function sampleOf(starter: ResearchStarter, workspaceId: Id<"ws">): Promise<string[]> {
  const workspace = starter.runtime.db.forWorkspace(workspaceId);
  const idle = and(
    not(companyBeingEmailed(workspace)),
    isNull(companies.archivedAt),
    notInArray(companies.domain, workspace.values(dncDomains, dncDomains.domain)),
  );
  const fresh = await workspace.select(companies, {
    where: and(
      not(inArray(companies.id, workspace.values(researchBriefs, researchBriefs.companyId))),
      idle,
    ),
    orderBy: [desc(companies.id)],
    limit: CALIBRATION_SAMPLE_SIZE,
  });
  const room = CALIBRATION_SAMPLE_SIZE - fresh.length;
  const again =
    room <= 0
      ? []
      : await workspace.select(companies, {
          where: and(
            inArray(
              companies.id,
              workspace.values(
                researchBriefs,
                researchBriefs.companyId,
                notInArray(researchBriefs.status, ["running", "waiting"]),
              ),
            ),
            idle,
          ),
          orderBy: [desc(companies.id)],
          limit: room,
        });
  return [...fresh, ...again].map((row) => row.id);
}

export async function startCalibration(
  starter: ResearchStarter,
  member: PersonaViewer,
  input: { readonly personaId: string; readonly correlationId: string },
): Promise<CalibrationRow> {
  const { runtime, logger } = starter;
  const definition = await personaDefinition(runtime.db, member, input.personaId);
  const version = definition.persona.version;
  const picked = await sampleOf(starter, member.workspaceId);
  if (picked.length === 0) throw new AppError(REVIEW_ERRORS.noCompanies);
  const started: string[] = [];
  let failure: AppError | null = null;
  for (const companyId of picked) {
    try {
      await startResearch(starter, {
        workspaceId: member.workspaceId,
        companyId: companyId as Id<"co">,
        personaId: definition.persona.id as Id<"prs">,
        personaVersion: version,
        actor: member.userId,
        correlationId: input.correlationId,
      });
      started.push(companyId);
    } catch (error) {
      // What did start is saved, so its sample can be marked (CR-222).
      if (!isAppError(error)) throw error;
      failure = error;
      logger.warn("calibration company not researched", { companyId, code: error.code });
    }
  }
  if (started.length === 0)
    throw failure === null || failure.code === RESEARCH_ERRORS.alreadyRunning.code
      ? new AppError(REVIEW_ERRORS.noCompanies)
      : failure;
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  const now = runtime.now();
  const fields = {
    personaId: definition.persona.id,
    personaVersion: version,
    companyIds: started,
    startedBy: member.userId,
    startedAt: now,
  };
  await runtime.db.batch([
    workspace.delete(calibrations, eq(calibrations.personaId, definition.persona.id)),
    workspace.insert(calibrations, fields),
  ]);
  logger.info("calibration started", {
    personaId: definition.persona.id,
    companies: started.length,
  });
  return { ...fields, workspaceId: member.workspaceId, createdAt: now, updatedAt: now };
}
