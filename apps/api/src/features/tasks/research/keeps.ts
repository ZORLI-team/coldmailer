/**
 * What research keeps for the persona's goal (CR-255): which things its
 * offer's goal asks for, and saving the answers as attributes of the
 * company and its people. An attribute that is missing is defined; a value
 * someone set is never replaced by an agent's.
 */
import { isAppError } from "@ce/core/errors";
import type { GoalKeep } from "@ce/core/goals";
import type { Kept } from "@ce/core/tasks";
import {
  and,
  attributeDefinitions,
  attributeValues,
  contacts,
  eq,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import type { Logger } from "@ce/core/logger";
import type { Id } from "@ce/core/ids";
import { offerOfPersona } from "../../angles/index.ts";
import { createDefinition, type AttributeContext } from "../../attributes/store.ts";
import { setValue } from "../../attributes/values.ts";
import { findGoal } from "../../goals/index.ts";
import type { Persona } from "./asks.ts";

export interface KeepContext {
  readonly db: Database;
  readonly workspaceId: Id<"ws">;
  readonly logger: Logger;
  readonly now: () => number;
}

/** What the goal of the persona's offer asks to keep; nothing without an offer. */
export async function keepsOf(
  context: Parameters<typeof offerOfPersona>[0],
  workspaceId: Id<"ws">,
  persona: Persona,
): Promise<readonly GoalKeep[]> {
  const personaId = persona.personaId as Id<"prs">;
  const offer = await offerOfPersona(context, { workspaceId, personaId }, persona.offerId);
  const goal = offer?.context.aim?.goal;
  if (goal === undefined) return [];
  return (await findGoal(context.runtime.db.forWorkspace(workspaceId), goal))?.keeps ?? [];
}

/** The attribute the value is kept in, made when it is not there; null when it was archived. */
async function definitionFor(repository: ScopedRepository, by: AttributeContext, keep: GoalKeep) {
  const { key, appliesTo, title, description, valueType } = keep;
  const [there] = await repository.select(attributeDefinitions, {
    where: and(eq(attributeDefinitions.appliesTo, appliesTo), eq(attributeDefinitions.key, key)),
    limit: 1,
  });
  if (there !== undefined) return there.archivedAt === null ? there : null;
  return await createDefinition(by, { key, appliesTo, title, description, valueType });
}

async function saveOne(
  repository: ScopedRepository,
  by: AttributeContext,
  keep: GoalKeep,
  entityId: string,
  value: Kept["value"],
): Promise<void> {
  const definition = await definitionFor(repository, by, keep);
  if (definition === null) return;
  const [known] = await repository.select(attributeValues, {
    where: and(
      eq(attributeValues.attributeId, definition.id),
      eq(attributeValues.entityId, entityId),
    ),
    limit: 1,
  });
  if (known === undefined) await setValue(by, keep.appliesTo, entityId, definition.id, value);
}

export async function saveKept(
  { db, workspaceId, logger, now }: KeepContext,
  { companyId, actor }: { readonly companyId: string; readonly actor: string },
  keeps: readonly GoalKeep[],
  kept: readonly Kept[],
): Promise<void> {
  if (kept.length === 0) return;
  const repository = db.forWorkspace(workspaceId);
  const people = await repository.select(contacts, { where: eq(contacts.companyId, companyId) });
  const byName = new Map(people.map(({ id, name }) => [name?.toLowerCase() ?? "", id]));
  for (const { key, person, value } of kept) {
    const target = person === null ? "company" : "contact";
    const keep = keeps.find((each) => each.key === key && each.appliesTo === target);
    const entityId = person === null ? companyId : byName.get(person.trim().toLowerCase());
    if (keep === undefined || entityId === undefined) continue;
    try {
      await saveOne(repository, { db, workspaceId, actor, now }, keep, entityId, value);
    } catch (error) {
      // A value of the wrong form, or no room for another attribute, never costs the research.
      if (!isAppError(error) || error.kind === "retryable") throw error;
      logger.warn("a value was not kept", { key, code: error.code });
    }
  }
}
