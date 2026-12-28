/** Which imports a member's agent gave, so that their addresses count as the agent's (CR-243). */
import { and, eq, imports, inJsonList, type ScopedRepository } from "@ce/db";
import type { ContactRow } from "../store.ts";

/** The ids of the imports that added `people` and that an agent asked for. */
export async function fromAgents(
  workspace: ScopedRepository,
  people: readonly ContactRow[],
): Promise<ReadonlySet<string | null>> {
  const ids = [...new Set(people.flatMap(({ importId }) => importId ?? []))];
  if (ids.length === 0) return new Set();
  const rows = await workspace.select(imports, {
    where: and(inJsonList(imports.id, ids), eq(imports.byAgent, true)),
  });
  return new Set(rows.map(({ id }) => id));
}
