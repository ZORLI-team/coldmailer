/**
 * Attribute values (CR-127) in the database: what a company, a contact or a
 * member holds for each attribute in use, with who set it and when, each
 * checked against its attribute's type. An archived attribute's values are
 * kept but not answered, and cannot be set until it is restored. A change
 * to a company's or contact's value is kept in the account history in the
 * same batch, with the value before (CR-133, `history.ts`).
 */
import { AppError } from "@ce/core/errors";
import {
  and,
  attributeValues,
  companies,
  contacts,
  eq,
  inJsonList,
  type AttributeTarget,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { ATTRIBUTE_ERRORS } from "./errors.ts";
import { changeRow, timelineCompanyOf } from "./history.ts";
import { definitionOf, definitionsOf, type AttributeContext, type DefinitionRow } from "./store.ts";
import { checkValue } from "./validate.ts";

export type ValueRow = Row<typeof attributeValues>;

/** A definition with the value one record holds, or null when it holds none. */
export interface AttributeWithValue {
  readonly definition: DefinitionRow;
  readonly value: ValueRow | null;
}

/**
 * Refuses a company or contact that is not in the workspace; a member lives
 * in BuildBase, so a member id is checked by the route that sets it (CR-128).
 */
export async function checkEntity(
  repository: ScopedRepository,
  target: AttributeTarget,
  entityId: string,
): Promise<void> {
  const table = target === "company" ? companies : target === "contact" ? contacts : null;
  if (table === null) return;
  const [row] = await repository.select(table, { where: eq(table.id, entityId), limit: 1 });
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.entityNotFound);
}

/** The values set on `entityIds` (all of one target), for definitions in use. */
export async function valuesOf(
  repository: ScopedRepository,
  target: AttributeTarget,
  entityIds: readonly string[],
): Promise<Map<string, AttributeWithValue[]>> {
  const answer = new Map<string, AttributeWithValue[]>();
  if (entityIds.length === 0) return answer;
  const [definitions, values] = await Promise.all([
    definitionsOf(repository, { appliesTo: target }),
    repository.select(attributeValues, {
      where: and(
        eq(attributeValues.appliesTo, target),
        inJsonList(attributeValues.entityId, [...entityIds]),
      ),
    }),
  ]);
  for (const entityId of entityIds)
    answer.set(
      entityId,
      definitions.flatMap((definition) => {
        const value = values.find(
          (row) => row.entityId === entityId && row.attributeId === definition.id,
        );
        return value === undefined ? [] : [{ definition, value }];
      }),
    );
  return answer;
}

/** Every definition in use for the record's target, each with the record's value or null. */
export async function attributesOf(
  repository: ScopedRepository,
  target: AttributeTarget,
  entityId: string,
): Promise<AttributeWithValue[]> {
  const [definitions, values] = await Promise.all([
    definitionsOf(repository, { appliesTo: target }),
    repository.select(attributeValues, {
      where: and(eq(attributeValues.appliesTo, target), eq(attributeValues.entityId, entityId)),
    }),
  ]);
  return definitions.map((definition) => ({
    definition,
    value: values.find((row) => row.attributeId === definition.id) ?? null,
  }));
}

async function definitionFor(
  repository: ScopedRepository,
  target: AttributeTarget,
  attributeId: string,
): Promise<DefinitionRow> {
  const definition = await definitionOf(repository, attributeId);
  if (definition.appliesTo !== target) throw new AppError(ATTRIBUTE_ERRORS.wrongTarget);
  return definition;
}

/** Sets the record's value, checked against the definition's type; answers it with its value. */
export async function setValue(
  context: AttributeContext,
  target: AttributeTarget,
  entityId: string,
  attributeId: string,
  input: unknown,
): Promise<AttributeWithValue> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const definition = await definitionFor(repository, target, attributeId);
  if (definition.archivedAt !== null) throw new AppError(ATTRIBUTE_ERRORS.archived);
  await checkEntity(repository, target, entityId);
  const checked = checkValue(definition, input);
  if (!checked.ok)
    throw new AppError(ATTRIBUTE_ERRORS.invalidValue, {
      details: { key: definition.key, expected: checked.problem },
    });
  const fields = { value: checked.value, setBy: context.actor, setAt: context.now() };
  const where = and(
    eq(attributeValues.attributeId, attributeId),
    eq(attributeValues.entityId, entityId),
  );
  const [current] = await repository.select(attributeValues, { where, limit: 1 });
  const companyId = await timelineCompanyOf(repository, target, entityId);
  const history =
    companyId === null || current?.value === checked.value
      ? null
      : changeRow(repository, context, {
          companyId,
          target,
          entityId,
          attributeId,
          before: current?.value ?? null,
          after: checked.value,
          replacing: current?.setAt ?? null,
        });
  let [row] = await withHistory(
    context,
    current === undefined
      ? repository.insert(
          attributeValues,
          { attributeId, appliesTo: target, entityId, ...fields },
          { ignoreConflicts: true },
        )
      : repository.update(attributeValues, fields, where),
    history,
  );
  // Another save landed between the read and this one: this one is the newer.
  row ??= (await repository.update(attributeValues, fields, where))[0];
  if (row === undefined) throw new AppError(ATTRIBUTE_ERRORS.notFound);
  return { definition, value: row };
}

/** Clears the record's value; answers the definition with the value it held, if any. */
export async function clearValue(
  context: AttributeContext,
  target: AttributeTarget,
  entityId: string,
  attributeId: string,
): Promise<AttributeWithValue> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const definition = await definitionFor(repository, target, attributeId);
  const where = and(
    eq(attributeValues.attributeId, attributeId),
    eq(attributeValues.entityId, entityId),
  );
  const [current] = await repository.select(attributeValues, { where, limit: 1 });
  if (current === undefined) return { definition, value: null };
  const companyId = await timelineCompanyOf(repository, target, entityId);
  const [row] = await withHistory(
    context,
    repository.delete(attributeValues, where),
    companyId === null
      ? null
      : changeRow(repository, context, {
          companyId,
          target,
          entityId,
          attributeId,
          before: current.value,
          after: null,
          replacing: current.setAt,
        }),
  );
  return { definition, value: row ?? null };
}

/** Runs `write`, with its history row in the same batch when there is one. */
async function withHistory(
  context: AttributeContext,
  write: ScopedQuery<ValueRow[]>,
  history: ScopedQuery<unknown> | null,
): Promise<ValueRow[]> {
  if (history === null) return await write;
  const [rows] = await context.db.batch([write, history]);
  return rows;
}
