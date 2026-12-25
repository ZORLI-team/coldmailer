/**
 * The first email of someone added after their company's research (CR-175),
 * registered in `src/events/handlers/index.ts` for `angle.requested`: their
 * address is checked as contact finding checks a known one, then an agent of
 * the workspace is asked to write it from the evidence the run saved
 * (CR-185), so the site is not read again, the company is not scored again
 * and nobody else there gets a second email to review.
 *
 * Safe to repeat: a person who has the run's angle is left alone, and so is
 * one whose company was researched again, turned away, or who is being
 * emailed by now.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { and, contacts, enrollments, eq, inArray, or } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/index.ts";
import { researchContextOn, type ResearchContext } from "../../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../../workflows/research/params.ts";
import { briefOf } from "../../../workflows/research/store.ts";
import { angleFor } from "../../angles/index.ts";
import { findContactsInRun } from "../../contacts/index.ts";
import { fitOf } from "../../fit/index.ts";
import { agentsDo } from "../../tasks/replies/setting.ts";

export const NEW_PEOPLE_HANDLER = "review.new_person_first_email";

const payloadSchema = z.object({
  contactId: idSchema("ct"),
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  runId: idSchema("cor"),
});

async function contactIn(research: ResearchContext, params: ResearchRunParams, contactId: string) {
  const [row] = await research.runtime.db
    .forWorkspace(params.workspaceId)
    .select(contacts, { where: eq(contacts.id, contactId), limit: 1 });
  return row ?? null;
}

/** Whether the first email may still be written. */
async function isNeeded(
  research: ResearchContext,
  params: ResearchRunParams,
  contactId: string,
): Promise<boolean> {
  const { db } = research.runtime;
  if (!(await isWorkspaceActive(db, params.workspaceId))) return false;
  const workspace = db.forWorkspace(params.workspaceId);
  const contact = await contactIn(research, params, contactId);
  if (contact === null || contact.status === "closed") return false;
  if ((await angleFor(workspace, contactId, params.runId)) !== null) return false;
  const live = await workspace.select(enrollments, {
    where: and(
      contact.email === null
        ? eq(enrollments.contactId, contactId)
        : or(eq(enrollments.contactId, contactId), eq(enrollments.address, contact.email)),
      inArray(enrollments.status, ["active", "paused"]),
    ),
    limit: 1,
  });
  if (live.length > 0) return false;
  const brief = await briefOf(workspace, params.companyId, params.personaId);
  return brief?.runId === params.runId && brief.status === "completed";
}

async function askForFirstEmail(
  research: ResearchContext,
  params: ResearchRunParams,
  contactId: string,
): Promise<void> {
  const { runtime, logger } = research;
  const { workspaceId, correlationId } = params;
  const repository = runtime.db.forWorkspace(workspaceId);
  if (
    !(await isNeeded(research, params, contactId)) ||
    !(await agentsDo(repository, WRITE_FIRST_EMAIL))
  ) {
    logger.info("first email not asked for", { contactId });
    return;
  }
  // No pages: only the people already known get their addresses made or checked.
  await findContactsInRun(research, params, []);
  const { askForFirstEmails } = await import("../../tasks/first-emails/add.ts");
  await askForFirstEmails({ runtime, repository, workspaceId, correlationId, logger }, params, {
    only: [contactId],
  });
}

export function newPersonWriter(): EventHandler {
  return Object.freeze({
    name: NEW_PEOPLE_HANDLER,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const ids = parseWith(payloadSchema, event.payload, { source: "angle.requested payload" });
      const workspaceId = parseWith(idSchema("ws"), event.workspaceId, {
        source: "event workspace",
      });
      const fit = await fitOf(context.repository, ids.companyId, ids.personaId);
      if (fit?.runId !== ids.runId || fit.status !== "accepted") return;
      const params: ResearchRunParams = {
        workspaceId,
        companyId: ids.companyId,
        personaId: ids.personaId,
        personaVersion: fit.personaVersion,
        runId: ids.runId,
        actor: event.actor,
        correlationId: event.correlationId,
      };
      await askForFirstEmail(researchContextOn(await workerEnv(), params), params, ids.contactId);
    },
  } satisfies EventHandler);
}
