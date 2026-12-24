/**
 * Angle writing as a step of the research run (F-040; the `write angles`
 * step in `workflows/research/steps.ts`, after `find contacts` and before
 * `save`): for a company fit scoring accepted in this run, one angle per
 * contact of the company (at most MAX_CONTACTS_PER_COMPANY), from the
 * run's evidence, which `save` stores as it is in the same run (the ids
 * are `<company>/research/<run>/evidence/<rank>`; every snippet was checked
 * against the stored page by `extract`). Thin research, or research with
 * no evidence, gets no angle: a person reviews it first. Each contact's
 * row and `angle.drafted` commit together, so a step the Workflow runs
 * again skips the contacts already written. Someone added to the company
 * after its run gets their angle from that same run's evidence with
 * `angleWriterFor`, one person at a time (CR-175,
 * `features/review/new-people`).
 */
import { MAX_CONTACTS_PER_COMPANY } from "@ce/core/constants";
import { asc, contacts, eq } from "@ce/db";
import type { ResearchContext } from "../../workflows/research/deps.ts";
import type { ResearchRunParams } from "../../workflows/research/params.ts";
import { anglePlanFor, type ContactRow, type RunFindings } from "./plan.ts";
import { saveAngle } from "./save.ts";
import { angleFor, type AngleOutcome } from "./store.ts";
import { writeAngle } from "./write.ts";

export interface AngleSummary {
  readonly written: number;
  readonly ready: number;
}

/** Writes one person's angle for the run; the one already written stays, answered as null. */
export type PersonWriter = (person: ContactRow) => Promise<AngleOutcome | null>;

/**
 * What writes a person's angle from the run's findings; null for thin
 * research, a company the run did not accept, or one that is gone.
 */
export async function angleWriterFor(
  research: ResearchContext,
  params: ResearchRunParams,
  found: RunFindings,
): Promise<PersonWriter | null> {
  const plan = await anglePlanFor(research, params, found);
  if (plan === null) return null;
  const { runtime, logger } = research;
  const workspace = runtime.db.forWorkspace(params.workspaceId);
  return async (person) => {
    if ((await angleFor(workspace, person.id, params.runId)) !== null) return null;
    const writing = await writeAngle(
      research.runner,
      {
        workspaceId: params.workspaceId,
        scope: params.actor === null ? {} : { memberId: params.actor },
        actor: params.actor,
        correlationId: params.correlationId,
      },
      await plan.contextFor(person),
    );
    return await saveAngle({ runtime, logger }, params, { base: plan.baseFor(person), writing });
  };
}

export async function writeAnglesInRun(
  research: ResearchContext,
  params: ResearchRunParams,
  found: RunFindings,
): Promise<AngleSummary | null> {
  const write = await angleWriterFor(research, params, found);
  if (write === null) return null;
  const people = await research.runtime.db.forWorkspace(params.workspaceId).select(contacts, {
    where: eq(contacts.companyId, params.companyId),
    orderBy: [asc(contacts.id)],
    limit: MAX_CONTACTS_PER_COMPANY,
  });
  const summary = { written: 0, ready: 0 };
  for (const person of people) {
    const outcome = await write(person);
    if (outcome === null) continue;
    summary.written += 1;
    if (outcome.status === "ready") summary.ready += 1;
  }
  return summary;
}
