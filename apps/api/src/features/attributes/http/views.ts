/** How attributes and their values are answered (CR-127). */
import type { z } from "@hono/zod-openapi";
import type { DefinitionRow } from "../store.ts";
import type { AttributeWithValue } from "../values.ts";
import type { accountAttributesSchema, definitionSchema, valueSchema } from "./schemas.ts";

export function definitionView(row: DefinitionRow): z.infer<typeof definitionSchema> {
  return {
    id: row.id,
    key: row.key,
    title: row.title,
    description: row.description,
    appliesTo: row.appliesTo,
    valueType: row.valueType,
    choices: row.choices ?? null,
    archivedAt: row.archivedAt,
    changedBy: row.changedBy,
    changedAt: row.updatedAt,
  };
}

export function valueView({ definition, value }: AttributeWithValue): z.infer<typeof valueSchema> {
  return {
    attributeId: definition.id,
    key: definition.key,
    title: definition.title,
    description: definition.description,
    valueType: definition.valueType,
    choices: definition.choices ?? null,
    value: value?.value ?? null,
    setBy: value?.setBy ?? null,
    setAt: value?.setAt ?? null,
  };
}

/** A company's account's attributes: the company's set values, then each person's. */
export function accountAttributesView(
  company: readonly AttributeWithValue[],
  people: ReadonlyMap<string, readonly AttributeWithValue[]>,
): z.infer<typeof accountAttributesSchema> {
  return {
    company: company.map(valueView),
    contacts: [...people.entries()]
      .filter(([, values]) => values.length > 0)
      .map(([contactId, values]) => ({ contactId, values: values.map(valueView) })),
  };
}
