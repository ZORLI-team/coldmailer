/**
 * Writing the first email of someone added after their company's research
 * (CR-175), registered in `src/events/handlers/index.ts` for
 * `angle.requested`: their address is checked as contact finding checks a
 * known one, then the angle is written from the evidence the run saved, so
 * the site is not read again, the company is not scored again and nobody
 * else there gets a second email to review. It is charged as one research
 * step in hosted mode; without credits nothing is written and the person
 * stays listed as new. Where the workspace's agents write first emails
 * (CR-185), it becomes a task for them, at no charge.
 *
 * Safe to repeat: a person who has the run's angle is left alone, and so is
 * one whose company was researched again, turned away, or who is being
 * emailed by now.
 */
import { BILLING_RESEARCH_STEP_CREDITS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { and, contacts, enrollments, eq, inArray, or } from "@ce/db";
import { z } from "zod";
import { workerEnv } from "../../../config/index.ts";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { BILLING_ERRORS, workerBilling } from "../../../platform/billing/index.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/index.ts";
import { researchContextOn, type ResearchContext } from "../../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../../workflows/research/params.ts";
import { briefOf, evidenceOf } from "../../../workflows/research/store.ts";
import { angleFor, angleWriterFor } from "../../angles/index.ts";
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

/** Whether the first email may still be written, and the run's saved number if so. */
async function savedRun(research: ResearchContext, params: ResearchRunParams, contactId: string) {
  const { db } = research.runtime;
  if (!(await isWorkspaceActive(db, params.workspaceId))) return null;
  const workspace = db.forWorkspace(params.workspaceId);
  const contact = await contactIn(research, params, contactId);
  if (contact === null || contact.status === "closed") return null;
  if ((await angleFor(workspace, contactId, params.runId)) !== null) return null;
  const live = await workspace.select(enrollments, {
    where: and(
      contact.email === null
        ? eq(enrollments.contactId, contactId)
        : or(eq(enrollments.contactId, contactId), eq(enrollments.address, contact.email)),
      inArray(enrollments.status, ["active", "paused"]),
    ),
    limit: 1,
  });
  if (live.length > 0) return null;
  const brief = await briefOf(workspace, params.companyId, params.personaId);
  if (brief?.runId !== params.runId || brief.status !== "completed") return null;
  return brief;
}

async function writeFirstEmail(
  research: ResearchContext,
  params: ResearchRunParams,
  contactId: string,
): Promise<void> {
  const brief = await savedRun(research, params, contactId);
  if (brief === null) {
    research.logger.info("first email not needed", { contactId });
    return;
  }
  const workspace = research.runtime.db.forWorkspace(params.workspaceId);
  if (await agentsDo(workspace, WRITE_FIRST_EMAIL)) {
    await findContactsInRun(research, params, []);
    const { runtime, logger } = research;
    const { askForFirstEmails } = await import("../../tasks/first-emails/add.ts");
    const { workspaceId, correlationId } = params;
    await askForFirstEmails(
      { runtime, repository: workspace, workspaceId, correlationId, logger },
      params,
      { only: [contactId] },
    );
    return;
  }
  const work = {
    key: `angle:${params.runId}:${contactId}`,
    credits: BILLING_RESEARCH_STEP_CREDITS,
    description: "First email for a new contact",
  };
  await workerBilling().charge(params.workspaceId, work, async (charge) => {
    // No pages: only the people already known get their addresses made or checked.
    await findContactsInRun(research, params, []);
    const write = await angleWriterFor(
      { ...research, runner: charge.runner(research.runner) },
      params,
      {
        run: brief.run,
        thin: false,
        brief: brief.brief,
        evidence: await evidenceOf(workspace, params.companyId, brief.run),
      },
    );
    // Read again: the check may have given them an address.
    const contact = await contactIn(research, params, contactId);
    if (write !== null && contact !== null) await write(contact);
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
      const research = researchContextOn(await workerEnv(), params);
      try {
        await writeFirstEmail(research, params, ids.contactId);
      } catch (error) {
        if (!isAppError(error) || error.code !== BILLING_ERRORS.insufficientCredits.code)
          throw error;
        context.logger.warn("first email not written: no credits", { contactId: ids.contactId });
      }
    },
  } satisfies EventHandler);
}
