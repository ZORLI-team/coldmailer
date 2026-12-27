/**
 * Approving strong first emails automatically (CR-241).
 *
 * `auto_approval_rules` (instance-scoped, workspace_id null): one row per
 * workspace that ever saved its checklist, so the every-minute job finds
 * the due ones without reading every workspace. An email that meets every
 * item is approved as `changed_by`, the person who last saved it. `due_at`
 * is null while there is nothing to do. What was approved this way is
 * marked on the decision (`angle_reviews.automatic`).
 */
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const autoApprovalRules = sqliteTable(
  "auto_approval_rules",
  {
    ...scopeColumns(),
    /** The workspace the rules are for (the row itself is instance-wide). */
    rulesWorkspaceId: text("rules_workspace_id").primaryKey(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    /** The lowest fit score of the company. */
    minScore: integer("min_score").notNull(),
    /** Whether a valid address made from the company's pattern will do. */
    allowGuessed: integer("allow_guessed", { mode: "boolean" }).notNull(),
    /** How many of the campaign's emails in a row a person approved without a change. */
    readFirst: integer("read_first").notNull(),
    /** Most emails approved this way in 24 hours. */
    perDay: integer("per_day").notNull(),
    /** Approvals whose email has not been sent are being taken back. */
    takingBack: integer("taking_back", { mode: "boolean" }).notNull(),
    /** Why the product turned it off by itself, or null. */
    stopReason: text("stop_reason", { enum: ["member_changed"] }),
    /** The API's own address when it was saved, for the emails' unsubscribe links. */
    baseUrl: text("base_url").notNull(),
    version: integer("version").notNull(),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
    /** When the job looks at the workspace next, or null. */
    dueAt: integer("due_at"),
  },
  (table) => [index("auto_approval_rules_workspace_due").on(table.workspaceId, table.dueAt)],
);
