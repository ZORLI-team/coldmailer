/**
 * Which research a task is for (CR-185): the brief of its run, and what the
 * persona version of that run asks about a company.
 */
import type { ResearchAsks } from "@ce/core/tasks";
import { and, eq, personaVersions, researchBriefs, type Row, type ScopedRepository } from "@ce/db";
import type { TaskContext, TaskRow } from "../context.ts";

export type Brief = Row<typeof researchBriefs>;
export type Persona = Row<typeof personaVersions>;

export const asksOf = (persona: Persona): ResearchAsks => ({
  industries: persona.companies.industries,
  disqualifiers: persona.disqualifiers.values,
  mustHaves: persona.mustHaves?.values ?? [],
  signals: persona.signals.values,
});

export async function personaOf(
  repository: ScopedRepository,
  { personaId, personaVersion }: Pick<Brief, "personaId" | "personaVersion">,
): Promise<Persona | null> {
  const [row] = await repository.select(personaVersions, {
    where: and(
      eq(personaVersions.personaId, personaId),
      eq(personaVersions.version, personaVersion),
    ),
    limit: 1,
  });
  return row ?? null;
}

/** The brief that still names the task's run; null for any other task, or once it was researched again. */
export async function briefOfTask(
  { repository }: Pick<TaskContext, "repository">,
  { companyId, runId }: Pick<TaskRow, "companyId" | "runId">,
): Promise<Brief | null> {
  if (companyId === null || runId === null) return null;
  const [row] = await repository.select(researchBriefs, {
    where: and(eq(researchBriefs.companyId, companyId), eq(researchBriefs.runId, runId)),
    limit: 1,
  });
  return row ?? null;
}
