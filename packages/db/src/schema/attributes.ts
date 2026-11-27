/**
 * Attributes (CR-127): what the workspace knows about a company, a contact
 * or one of its own members (the sender), as named values reply drafts read.
 *
 * - `attribute_definitions`: one per workspace, target and key: a lower
 *   snake_case `key` that says what it holds, a short `title`, a
 *   `description` of what it means and how the AI should use it, the target
 *   it `applies_to` (`company`, `contact` or `member`) and its `value_type`
 *   (`text`, `number`, `yes_no` or `choice`, with its `choices`). Archived
 *   ones keep their values but reach no draft.
 * - `attribute_values`: one per definition and entity (a `co_` company, a
 *   `ct_` contact or a member's user id), with who set it and when.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const ATTRIBUTE_TARGETS = ["company", "contact", "member"] as const;
const ATTRIBUTE_VALUE_TYPES = ["text", "number", "yes_no", "choice"] as const;
export type AttributeTarget = (typeof ATTRIBUTE_TARGETS)[number];
export type AttributeValueType = (typeof ATTRIBUTE_VALUE_TYPES)[number];

/** A stored value: text or a choice as a string, a number, or yes (true) and no (false). */
export type AttributeValue = string | number | boolean;

export const attributeDefinitions = sqliteTable(
  "attribute_definitions",
  {
    ...scopeColumns(),
    /** An `atr_` id. */
    id: text("id").primaryKey(),
    /** Lower snake_case, unique within the workspace and target. */
    key: text("key").notNull(),
    title: text("title").notNull(),
    /** What it means and how the AI should use it. */
    description: text("description").notNull(),
    appliesTo: text("applies_to", { enum: ATTRIBUTE_TARGETS }).notNull(),
    valueType: text("value_type", { enum: ATTRIBUTE_VALUE_TYPES }).notNull(),
    /** The choices of a `choice` attribute; null for the other types. */
    choices: text("choices", { mode: "json" }).$type<string[] | null>(),
    /** When it was archived; null while in use. */
    archivedAt: integer("archived_at"),
    /** Who defined or last changed it: a user id or an agent's. */
    changedBy: text("changed_by").notNull(),
  },
  (table) => [
    uniqueIndex("attribute_definitions_workspace_target_key").on(
      table.workspaceId,
      table.appliesTo,
      table.key,
    ),
  ],
);

export const attributeValues = sqliteTable(
  "attribute_values",
  {
    ...scopeColumns(),
    attributeId: text("attribute_id").notNull(),
    appliesTo: text("applies_to", { enum: ATTRIBUTE_TARGETS }).notNull(),
    /** The company (`co_`), the contact (`ct_`) or the member (their user id). */
    entityId: text("entity_id").notNull(),
    value: text("value", { mode: "json" }).$type<AttributeValue>().notNull(),
    /** Who set it, and when (Unix ms). */
    setBy: text("set_by").notNull(),
    setAt: integer("set_at").notNull(),
  },
  (table) => [
    uniqueIndex("attribute_values_workspace_attribute_entity").on(
      table.workspaceId,
      table.attributeId,
      table.entityId,
    ),
    index("attribute_values_workspace_entity").on(
      table.workspaceId,
      table.appliesTo,
      table.entityId,
    ),
  ],
);
