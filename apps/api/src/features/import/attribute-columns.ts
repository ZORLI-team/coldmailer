/**
 * Columns of a CSV that fill the workspace's own attributes (CR-261). A
 * column no import field takes is guessed for the company or contact
 * attribute whose key or title its header is; the person or agent may choose
 * others, by attribute id. Each cell becomes a value of its attribute's
 * type; one that does not fit is left out and reported, and the rest of the
 * row is imported.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  attributeValues,
  companies,
  contacts,
  inJsonList,
  valueById,
  type AttributeTarget,
  type AttributeValue,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import { definitionsOf, valueOfCell, type DefinitionRow } from "../attributes/index.ts";
import { partsOf } from "./chunks.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import type { ColumnMapping } from "./fields.ts";

/** Which column (0 for the first) feeds each attribute, by its id. */
export type AttributeMapping = Record<string, number>;

/** Values of one record, by attribute id. */
export type SavedValues = Readonly<Record<string, AttributeValue>>;

export interface AttributeColumn {
  readonly definition: DefinitionRow;
  readonly column: number;
}

/** The attributes an import can fill: the companies' and the people's, in use. */
export async function importableAttributes(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<DefinitionRow[]> {
  const all = await definitionsOf(db.forWorkspace(workspaceId));
  return all.filter(({ appliesTo }) => appliesTo !== "member");
}

const keyOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The attributes whose key or title is the header of a column no field takes; the company's first. */
export function guessAttributes(
  headers: readonly string[],
  fields: ColumnMapping,
  definitions: readonly DefinitionRow[],
): AttributeMapping {
  const taken = new Set(Object.values(fields));
  const mapping: AttributeMapping = {};
  const inOrder = [
    ...definitions.filter(({ appliesTo }) => appliesTo === "company"),
    ...definitions.filter(({ appliesTo }) => appliesTo === "contact"),
  ];
  for (const { id, key, title } of inOrder) {
    const names = new Set([keyOf(key), keyOf(title)]);
    const column = headers.findIndex((header, at) => {
      const name = keyOf(header);
      return name !== "" && !taken.has(at) && names.has(name);
    });
    if (column === -1) continue;
    mapping[id] = column;
    taken.add(column);
  }
  return mapping;
}

/** Refuses a column the file lacks or something else takes, and an attribute not in use here. */
export function checkAttributes(
  mapping: AttributeMapping,
  fields: ColumnMapping,
  columns: number,
  definitions: readonly DefinitionRow[],
): AttributeColumn[] {
  const used = [...Object.values(fields), ...Object.values(mapping)];
  if (used.some((column) => column >= columns) || new Set(used).size !== used.length)
    throw new AppError(IMPORT_ERRORS.badMapping);
  return Object.entries(mapping).map(([id, column]) => {
    const definition = definitions.find((each) => each.id === id);
    if (definition === undefined) throw new AppError(IMPORT_ERRORS.unknownAttribute);
    return { definition, column };
  });
}

/** What one row's cells say for the attributes of `target`, and the titles of those that do not fit. */
export function savedValuesOf(
  row: readonly string[],
  columns: readonly AttributeColumn[],
  target: AttributeTarget,
): { readonly values: SavedValues; readonly misfits: readonly string[] } {
  const values: Record<string, AttributeValue> = {};
  const misfits: string[] = [];
  for (const { definition, column } of columns) {
    const text = row[column]?.trim() ?? "";
    if (definition.appliesTo !== target || text === "") continue;
    const value = valueOfCell(definition, text);
    if (value === null) misfits.push(definition.title);
    else values[definition.id] = value;
  }
  return { values, misfits };
}

/** The attributes' columns by `attribute.<key>`, as the import record keeps them. */
export function attributesByHeader(
  columns: readonly AttributeColumn[],
  headers: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    columns.map(({ definition, column }) => [`attribute.${definition.key}`, headers[column] ?? ""]),
  );
}

/** Records in one statement: their longest values together stay well under D1's longest text. */
const RECORDS_AT_ONCE = 250;

/** The inserts of what new records hold: one for each attribute and RECORDS_AT_ONCE of them, after the records' own. */
export function savedValueInserts(
  workspace: ScopedRepository,
  target: "company" | "contact",
  records: readonly { readonly id: string; readonly values: SavedValues | undefined }[],
  { userId, now }: { readonly userId: string; readonly now: number },
) {
  const table = target === "company" ? companies : contacts;
  const byAttribute = new Map<string, [string, AttributeValue][]>();
  for (const { id, values } of records)
    for (const [attributeId, value] of Object.entries(values ?? {})) {
      const held = byAttribute.get(attributeId);
      if (held === undefined) byAttribute.set(attributeId, [[id, value]]);
      else held.push([id, value]);
    }
  return [...byAttribute].flatMap(([attributeId, held]) =>
    partsOf(held, RECORDS_AT_ONCE).map((part) =>
      workspace.insertFrom(
        attributeValues,
        table,
        {
          attributeId,
          appliesTo: target,
          entityId: table.id,
          value: valueById(
            table.id,
            Object.fromEntries(part.map(([id, value]) => [id, JSON.stringify(value)])),
          ),
          setBy: userId,
          setAt: now,
        },
        inJsonList(
          table.id,
          part.map(([id]) => id),
        ),
      ),
    ),
  );
}
