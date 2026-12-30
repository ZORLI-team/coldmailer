/** Conditions on the attribute values records hold, and writing many at once (CR-261). */
import { sql, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";

/** What a saved attribute value (CR-261) must be: any at all, exactly this, text holding this, or a number in a range. */
export type AttributeTest =
  | { readonly kind: "any" }
  | { readonly kind: "is"; readonly value: string | number | boolean }
  | { readonly kind: "contains"; readonly text: string }
  | {
      readonly kind: "between";
      readonly atLeast: number | undefined;
      readonly atMost: number | undefined;
    };

function attributeTestSql(test: AttributeTest): SQL {
  const value = sql`json_extract(v.value, '$')`;
  switch (test.kind) {
    case "any":
      return sql`1`;
    case "is":
      return sql`${value} = ${typeof test.value === "boolean" ? Number(test.value) : test.value}`;
    case "contains":
      return sql`instr(lower(${value}), lower(${test.text})) > 0`;
    case "between":
      return sql.join(
        [
          ...(test.atLeast === undefined ? [] : [sql`${value} >= ${test.atLeast}`]),
          ...(test.atMost === undefined ? [] : [sql`${value} <= ${test.atMost}`]),
        ],
        sql` and `,
      );
  }
}

/** Whether the record in `entity` holds a value of attribute `attributeId` that passes `test` (CR-261). */
export function attributeValueIs(
  entity: SQLiteColumn,
  workspace: SQLiteColumn,
  attributeId: string,
  test: AttributeTest,
): SQL {
  return sql`${entity} in (select v.entity_id from attribute_values v where v.workspace_id = ${workspace} and v.attribute_id = ${attributeId} and ${attributeTestSql(test)})`;
}

/** Whether the record in `entity` holds no value of attribute `attributeId` (CR-261). */
export function attributeNotSet(
  entity: SQLiteColumn,
  workspace: SQLiteColumn,
  attributeId: string,
): SQL {
  return sql`not exists (select 1 from attribute_values v where v.workspace_id = ${workspace} and v.attribute_id = ${attributeId} and v.entity_id = ${entity})`;
}

/** What `id` maps to in `values`, for an insert that takes one value for each row it reads (CR-261). */
export function valueById(id: SQLiteColumn, values: Readonly<Record<string, string>>): SQL {
  return sql`json_extract(${JSON.stringify(values)}, '$."' || ${id} || '"')`;
}
