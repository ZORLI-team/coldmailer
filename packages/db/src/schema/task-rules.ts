/**
 * Rules that add tasks (CR-185, docs/REFERENCE.md, Rules).
 * - `task_rules`: when, only if and do, as data a workspace changes.
 * - `task_rule_runs`: one row for each thing that started a rule, written
 *   before its tasks: the same thing never starts it twice, and a rule over
 *   its daily limit adds nothing. It says why when nothing was added.
 */
import type { TaskRuleContent, TaskRuleOutcome, TaskRuleStart } from "@ce/core/tasks";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const taskRules = sqliteTable(
  "task_rules",
  {
    ...scopeColumns(),
    /** A `trl_` id. */
    id: text("id").primaryKey(),
    /** The ready-made rule it came from; for a workspace's own, its id. */
    key: text("key").notNull(),
    /** Up by one on every change, so that two people do not overwrite each other. */
    version: integer("version").notNull(),
    on: integer("is_on", { mode: "boolean" }).notNull(),
    /** What starts it, as in `content`, to find the rules of an event. */
    start: text("start").$type<TaskRuleStart>().notNull(),
    content: text("content", { mode: "json" }).$type<TaskRuleContent>().notNull(),
    /** Who saved it: a user id, or `system` for a ready-made rule. */
    changedBy: text("changed_by").notNull(),
    /** When a person removed it; a ready-made one stays known, so it does not come back. */
    removedAt: integer("removed_at"),
  },
  (table) => [
    uniqueIndex("task_rules_workspace_key").on(table.workspaceId, table.key),
    index("task_rules_start").on(table.workspaceId, table.start, table.on),
  ],
);

export const taskRuleRuns = sqliteTable(
  "task_rule_runs",
  {
    ...scopeColumns(),
    ruleId: text("rule_id").notNull(),
    /** What started it, such as `msg_…`: the same one starts a rule once. */
    cause: text("cause").notNull(),
    outcome: text("outcome").$type<TaskRuleOutcome>().notNull(),
    companyId: text("company_id"),
    contactId: text("contact_id"),
    /** The tasks it added; null until all of them are there. */
    taskIds: text("task_ids", { mode: "json" }).$type<string[]>(),
  },
  (table) => [
    primaryKey({ columns: [table.ruleId, table.cause] }),
    index("task_rule_runs_workspace").on(
      table.workspaceId,
      table.ruleId,
      table.outcome,
      table.createdAt,
    ),
    index("task_rule_runs_contact").on(table.workspaceId, table.contactId),
  ],
);
