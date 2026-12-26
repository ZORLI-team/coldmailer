/**
 * Asking to research a persona's companies beyond calibration (CR-121):
 * the companies named, or every company still waiting for research for the
 * persona's current version (newest first), at most
 * RESEARCH_BATCH_MAX_COMPANIES a request. Only in an active workspace, one
 * running batch per persona. A named company is skipped when it is not in
 * the workspace, is archived, its domain is on the do-not-contact list, a run is going
 * for it, or it was researched for this version already. The batch row
 * (every company `queued` or `skipped`) and `research.batch_requested`
 * commit together; the batch handler (`advance.ts`) starts the runs a few
 * at a time from the research queue, so a request never starts hundreds of
 * Workflows itself.
 */
import { RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Logger } from "@ce/core/logger";
import { companies, desc, researchBatches, type ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/index.ts";
import { RESEARCH_ERRORS } from "../../../workflows/research/index.ts";
import { doNotContactLists } from "../../import/dnc.ts";
import { personaDefinition } from "../../personas/index.ts";
import type { PersonaViewer } from "../../personas/visible.ts";
import { REVIEW_ERRORS } from "../errors.ts";

import { endBatch } from "./advance.ts";
import {
  briefsFor,
  companiesOf,
  isResearchedFor,
  latestBatch,
  waitingFilter,
  type BatchItem,
  type BatchRow,
} from "./store.ts";

export interface ResearchRequest {
  readonly personaId: string;
  /** The companies to research; every waiting company (up to the cap) when left out. */
  readonly companyIds?: readonly string[] | undefined;
  readonly correlationId: string;
}

/** Companies waiting for research for the persona version, newest first; `limit` of them. */
export async function waitingCompanies(
  workspace: ScopedRepository,
  personaId: string,
  personaVersion: number,
  limit: number,
) {
  return await workspace.select(companies, {
    where: waitingFilter(workspace, personaId, personaVersion),
    orderBy: [desc(companies.id)],
    limit,
  });
}

async function namedItems(
  workspace: ScopedRepository,
  ids: readonly string[],
  personaId: string,
  personaVersion: number,
): Promise<BatchItem[]> {
  const unique = [...new Set(ids)];
  const found = new Map((await companiesOf(workspace, unique)).map((row) => [row.id, row]));
  const blocked = await doNotContactLists.blocked(
    workspace,
    [...found.values()].map(({ domain }) => domain),
  );
  // Every persona's brief of each company: a run for any of them keeps the company busy.
  const briefs = await briefsFor(workspace, [...found.keys()]);
  return unique.map((companyId) => {
    const company = found.get(companyId);
    const own = briefs.filter((brief) => brief.companyId === companyId);
    let reason: string | null = null;
    if (company === undefined) reason = "not_found";
    else if (company.archivedAt !== null) reason = "archived";
    else if (blocked.has(company.domain)) reason = "do_not_contact";
    else if (own.some(({ status }) => status === "running" || status === "waiting"))
      reason = "running";
    else if (own.some((brief) => isResearchedFor(brief, personaId, personaVersion)))
      reason = "researched";
    return { companyId, state: reason === null ? "queued" : "skipped", runId: null, reason };
  });
}

async function pickedItems(
  workspace: ScopedRepository,
  personaId: string,
  personaVersion: number,
): Promise<BatchItem[]> {
  const rows = await waitingCompanies(
    workspace,
    personaId,
    personaVersion,
    RESEARCH_BATCH_MAX_COMPANIES,
  );
  const blocked = await doNotContactLists.blocked(
    workspace,
    rows.map((row) => row.domain),
  );
  return rows.map((row) => {
    const skipped = blocked.has(row.domain);
    return {
      companyId: row.id,
      state: skipped ? "skipped" : "queued",
      runId: null,
      reason: skipped ? "do_not_contact" : null,
    };
  });
}

/** Records the batch and asks the batch handler to start it; answers the batch row. */
export async function requestResearch(
  context: { readonly runtime: EventRuntime; readonly logger: Logger },
  member: PersonaViewer,
  request: ResearchRequest,
): Promise<BatchRow> {
  const { runtime, logger } = context;
  const definition = await personaDefinition(runtime.db, member, request.personaId);
  if (!(await isWorkspaceActive(runtime.db, member.workspaceId)))
    throw new AppError(RESEARCH_ERRORS.workspaceInactive);
  const personaId = definition.persona.id;
  const personaVersion = definition.persona.version;
  const workspace = runtime.db.forWorkspace(member.workspaceId);
  if ((await latestBatch(workspace, personaId))?.status === "running")
    throw new AppError(REVIEW_ERRORS.researchRunning);
  const items =
    request.companyIds === undefined
      ? await pickedItems(workspace, personaId, personaVersion)
      : await namedItems(workspace, request.companyIds, personaId, personaVersion);
  const queued = items.filter((item) => item.state === "queued").length;
  if (queued === 0)
    throw new AppError(REVIEW_ERRORS.nothingToResearch, {
      details: { skipped: items.length },
    });
  const event = createEvent(
    getEvent("research.batch_requested", 1),
    {
      workspaceId: member.workspaceId,
      subject: `persona:${personaId}`,
      actor: member.userId,
      correlationId: request.correlationId,
      payload: {
        personaId: personaId,
        personaVersion,
        queued,
        skipped: items.length - queued,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const fields = {
    id: event.id,
    personaId,
    personaVersion,
    correlationId: request.correlationId,
    status: "running" as const,
    stopReason: null,
    items,
    revision: 1,
    requestedBy: member.userId,
    finishedAt: null,
  };
  await commitAndDispatch(
    runtime,
    workspace.unitOfWork().add(workspace.insert(researchBatches, fields)),
    [event],
    logger,
  );
  logger.info("research batch requested", { personaId, queued, skipped: items.length - queued });
  const now = runtime.now();
  return { ...fields, workspaceId: member.workspaceId, createdAt: now, updatedAt: now };
}

/** Stops the persona's running batch: started runs finish, queued companies are skipped. */
export async function stopResearch(
  context: { readonly runtime: EventRuntime; readonly logger: Logger },
  member: PersonaViewer,
  personaId: string,
): Promise<void> {
  const definition = await personaDefinition(context.runtime.db, member, personaId);
  const workspace = context.runtime.db.forWorkspace(member.workspaceId);
  const batch = await latestBatch(workspace, definition.persona.id);
  const stopped =
    batch?.status === "running" &&
    (await endBatch(context, member.workspaceId, batch.id, "stopped_by_person"));
  if (!stopped) throw new AppError(REVIEW_ERRORS.researchNotRunning);
}
