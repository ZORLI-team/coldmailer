/**
 * Attributes (CR-127) in the database: a workspace's definitions (the
 * values set on records are in `values.ts`). A definition's target and
 * value type are fixed once it is made; its key, title, description and
 * choices may change. An archived definition keeps its values, shows only
 * when asked for, and reaches no draft; its values cannot be set until it is
 * restored.
 */
import { ATTRIBUTES_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  and,
  asc,
  attributeDefinitions,
  eq,
  isNull,
  type AttributeTarget,
  type AttributeValue,
  type AttributeValueType,
  type Database,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { ATTRIBUTE_ERRORS } from "./errors.ts";
import { choicesProblem } from "./validate.ts";

export type DefinitionRow = Row<typeof attributeDefinitions>;

/** Who changes attributes, in which workspace, and the clock. */
export interface AttributeContext {
  readonly db: Database;
  readonly workspaceId: string;
  /** A user id or an agent's. */
  readonly actor: string;
  readonly now: () => number;
}

export interface DefinitionInput {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly appliesTo: AttributeTarget;
  readonly valueType: AttributeValueType;
  readonly choices?: readonly string[] | null | undefined;
}

export type DefinitionChange = Partial<
  Pick<DefinitionInput, "key" | "title" | "description" | "choices">
>;

/** The definitions, oldest first: in use, or archived ones when `archived`, of one target or all. */
export async function definitionsOf(
  repository: ScopedRepository,
  options: { readonly appliesTo?: AttributeTarget | undefined; readonly archived?: boolean } = {},
): Promise<DefinitionRow[]> {
  const rows = await repository.select(attributeDefinitions, {
    ...(options.appliesTo === undefined
      ? {}
      : { where: eq(attributeDefinitions.appliesTo, options.appliesTo) }),
    orderBy: [asc(attributeDefinitions.createdAt), asc(attributeDefinitions.id)],
  });
  return rows.filter((row) => (row.archivedAt !== null) === (options.archived ?? false));
}

export async function definitionOf(
  repository: ScopedRepository,
  id: string,
): Promise<DefinitionRow> {
  const [row] = await repository.select(attributeDefinitions, {
    where: eq(attributeDefinitions.id, id),
    limit: 1,
  });
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.notFound);
  return row;
}

function checkChoices(valueType: AttributeValueType, choices: readonly string[] | null) {
  const problem = choicesProblem(valueType, choices);
  if (problem !== null)
    throw new AppError(ATTRIBUTE_ERRORS.invalidDefinition, { details: { problem } });
  return valueType === "choice" ? (choices ?? []).map((each) => each.trim()) : null;
}

async function keyFree(
  repository: ScopedRepository,
  appliesTo: AttributeTarget,
  key: string,
  except: string | null,
) {
  const [row] = await repository.select(attributeDefinitions, {
    where: and(eq(attributeDefinitions.appliesTo, appliesTo), eq(attributeDefinitions.key, key)),
    limit: 1,
  });
  if (row === undefined || row.id === except) return;
  throw new AppError(
    row.archivedAt === null ? ATTRIBUTE_ERRORS.keyTaken : ATTRIBUTE_ERRORS.keyArchived,
  );
}

/** Archived attributes hold no place (CR-223). */
async function placeLeft(repository: ScopedRepository) {
  const inUse = await repository.select(attributeDefinitions, {
    where: isNull(attributeDefinitions.archivedAt),
  });
  if (inUse.length >= ATTRIBUTES_MAX) throw new AppError(ATTRIBUTE_ERRORS.tooMany);
}

export async function createDefinition(
  context: AttributeContext,
  input: DefinitionInput,
): Promise<DefinitionRow> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const choices = checkChoices(input.valueType, input.choices ?? null);
  await placeLeft(repository);
  await keyFree(repository, input.appliesTo, input.key, null);
  const [row] = await repository.insert(
    attributeDefinitions,
    {
      id: newId("atr"),
      key: input.key,
      title: input.title,
      description: input.description,
      appliesTo: input.appliesTo,
      valueType: input.valueType,
      choices,
      archivedAt: null,
      changedBy: context.actor,
    },
    { ignoreConflicts: true },
  );
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.keyTaken);
  return row;
}

export async function updateDefinition(
  context: AttributeContext,
  id: string,
  change: DefinitionChange,
): Promise<DefinitionRow> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const current = await definitionOf(repository, id);
  const choices =
    change.choices === undefined
      ? current.choices
      : checkChoices(current.valueType, change.choices);
  if (change.key !== undefined && change.key !== current.key)
    await keyFree(repository, current.appliesTo, change.key, id);
  const [row] = await repository.update(
    attributeDefinitions,
    {
      ...(change.key === undefined ? {} : { key: change.key }),
      ...(change.title === undefined ? {} : { title: change.title }),
      ...(change.description === undefined ? {} : { description: change.description }),
      choices,
      changedBy: context.actor,
    },
    eq(attributeDefinitions.id, id),
  );
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.notFound);
  return row;
}

/** Archives (`archive: true`) or restores the definition; doing it twice changes nothing. */
export async function setDefinitionArchived(
  context: AttributeContext,
  id: string,
  archive: boolean,
): Promise<DefinitionRow> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const current = await definitionOf(repository, id);
  if ((current.archivedAt !== null) === archive) return current;
  if (!archive) await placeLeft(repository);
  const [row] = await repository.update(
    attributeDefinitions,
    { archivedAt: archive ? context.now() : null, changedBy: context.actor },
    eq(attributeDefinitions.id, id),
  );
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.notFound);
  return row;
}

export type { AttributeValue };
