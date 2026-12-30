/**
 * Goals and wins (CR-255): what outreach is for, and what came of it.
 *
 * - `goals`: the goals a workspace made or changed. A ready-made goal
 *   (`@ce/core/goals`) has a row only once the workspace changed or archived
 *   it; the row then stands in for it. Offers name a goal by its key.
 * - `wins`: one row per person (or company, when no person is named), goal,
 *   win and time it happened (`occurrence`, CR-259). `waiting` ones are not true yet and an agent looks again at
 *   `next_check_at`; `won` ones count in results; `lost` ones were true and
 *   no longer are; `undone` ones a person took back. The enrolment that
 *   last emailed them is kept with its campaign and persona, and the day of
 *   its first email, which results count by (as replies, CR-139).
 */
import type { GoalKeep, GoalWin } from "@ce/core/goals";
import { WIN_STATUSES } from "@ce/core/kinds";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const goals = sqliteTable(
  "goals",
  {
    ...scopeColumns(),
    /** A `gol_` id. */
    id: text("id").primaryKey(),
    /** Lower snake_case, unique within the workspace; offers and wins name it. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    /** Whether emails for it sell. */
    sells: integer("sells", { mode: "boolean" }).notNull(),
    want: text("want").notNull(),
    lookFor: text("look_for").notNull(),
    wins: text("wins", { mode: "json" }).$type<GoalWin[]>().notNull(),
    keeps: text("keeps", { mode: "json" }).$type<GoalKeep[]>().notNull(),
    /** When it was archived: no new offer takes it; null while in use. */
    archivedAt: integer("archived_at"),
    /** Who made or last changed it: a user id. */
    changedBy: text("changed_by").notNull(),
  },
  (table) => [uniqueIndex("goals_workspace_key").on(table.workspaceId, table.key)],
);

export const wins = sqliteTable(
  "wins",
  {
    ...scopeColumns(),
    /** A `win_` id. */
    id: text("id").primaryKey(),
    /** The person (`ct_`), or the company (`co_`) when no person is named. */
    subjectId: text("subject_id").notNull(),
    companyId: text("company_id").notNull(),
    contactId: text("contact_id"),
    /** The goal's and the win's key, and their names when it was recorded. */
    goal: text("goal").notNull(),
    goalName: text("goal_name").notNull(),
    win: text("win").notNull(),
    /** 1 the first time they did it, 2 the second (CR-259). */
    occurrence: integer("occurrence").notNull().default(1),
    winName: text("win_name").notNull(),
    status: text("status", { enum: WIN_STATUSES }).notNull(),
    /** The page that shows it, and what was said about it. */
    link: text("link"),
    note: text("note"),
    enrollmentId: text("enrollment_id"),
    campaignId: text("campaign_id"),
    personaId: text("persona_id"),
    /** The UTC day of the enrolment's first email, `YYYY-MM-DD`; null when none was sent. */
    day: text("day"),
    /** When it came true (Unix ms); null while waiting. */
    wonAt: integer("won_at"),
    /** How often an agent looked since it last changed, when it last did, and when the next look is due. */
    checks: integer("checks").notNull(),
    checkedAt: integer("checked_at"),
    nextCheckAt: integer("next_check_at"),
    /** The task that looks next; null when none does. */
    taskId: text("task_id"),
    /** Who recorded it: a user id, or the agent's id for a check. */
    recordedBy: text("recorded_by").notNull(),
  },
  (table) => [
    uniqueIndex("wins_workspace_subject_goal_win_occurrence").on(
      table.workspaceId,
      table.subjectId,
      table.goal,
      table.win,
      table.occurrence,
    ),
    index("wins_workspace_company").on(table.workspaceId, table.companyId),
    index("wins_workspace_task").on(table.workspaceId, table.taskId),
    index("wins_workspace_day").on(table.workspaceId, table.day),
  ],
);
