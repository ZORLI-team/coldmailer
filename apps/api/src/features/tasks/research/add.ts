/**
 * Adding the task to research a company (CR-185), once its pages are saved:
 * one for each run, with the persona's rules as questions in its form.
 */
import { researchForm, RESEARCH_COMPANY, withKeeps } from "@ce/core/tasks";
import { companies, eq } from "@ce/db";
import type { TaskContext } from "../context.ts";
import { createTask, type CreatedTask } from "../create.ts";
import { typeOf } from "../types/store.ts";
import { asksOf, briefOfTask, personaOf } from "./asks.ts";
import { keepsOf } from "./keeps.ts";

/** Who adds these tasks. */
export const PRODUCT = Object.freeze({ userId: "system", mailboxIds: [] });

export interface ResearchRun {
  readonly companyId: string;
  readonly runId: string;
}

/** Null when the run is no longer the company's newest for its persona, or waits for nobody. */
export async function askForResearch(
  context: TaskContext,
  run: ResearchRun,
): Promise<CreatedTask | null> {
  const { repository, runtime } = context;
  const brief = await briefOfTask(context, run);
  if (brief?.status !== "waiting") return null;
  const [persona, [company], type] = await Promise.all([
    personaOf(repository, brief),
    repository.select(companies, { where: eq(companies.id, run.companyId), limit: 1 }),
    typeOf({ db: runtime.db, repository }, RESEARCH_COMPANY),
  ]);
  if (persona === null || company === undefined) return null;
  const name = company.name ?? company.domain;
  return await createTask(
    context,
    PRODUCT,
    {
      type: RESEARCH_COMPANY,
      title: `Research ${name}`,
      details: `Find out whether ${name} (${company.domain}) is a company for "${persona.name}", and what a first email could start from.`,
      fields: withKeeps(
        researchForm(type.content.fields, asksOf(persona)),
        await keepsOf(context, context.workspaceId, persona),
      ),
      companyId: run.companyId,
      runId: run.runId,
      cause: run.runId,
    },
    { by: "product" },
  );
}
