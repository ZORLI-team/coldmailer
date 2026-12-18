/**
 * Reading personas through a workspace's scoped repository (F-034), so every
 * query names the workspace.
 */
import { RESOURCES_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  eq,
  offers,
  personaVersions,
  personas,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";

export type PersonaRow = Row<typeof personas>;
export type PersonaVersionRow = Row<typeof personaVersions>;

export async function findPersona(
  repository: ScopedRepository,
  personaId: string,
): Promise<PersonaRow | null> {
  const [row] = await repository.select(personas, {
    where: eq(personas.id, personaId),
    limit: 1,
  });
  return row ?? null;
}

export async function versionOf(
  repository: ScopedRepository,
  personaId: string,
  version: number,
): Promise<PersonaVersionRow | null> {
  const [row] = await repository.select(personaVersions, {
    where: and(eq(personaVersions.personaId, personaId), eq(personaVersions.version, version)),
    limit: 1,
  });
  return row ?? null;
}

/** The personas with these ids (at most a page of the visible resources). */
export async function personasById(
  repository: ScopedRepository,
  ids: readonly string[],
): Promise<PersonaRow[]> {
  if (ids.length === 0) return [];
  return await repository.select(personas, {
    where: inJsonList(personas.id, [...ids]),
    limit: RESOURCES_PAGE_SIZE,
  });
}

/** The names of these offers in the workspace, by id. */
export async function offerNames(
  repository: ScopedRepository,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await repository.select(offers, {
    where: inJsonList(offers.id, wanted),
    limit: wanted.length,
  });
  return new Map(rows.map((row) => [row.id, row.name]));
}
