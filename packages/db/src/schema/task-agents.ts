/**
 * The agents that do the tasks of `tasks.ts` (CR-185): who asks for work,
 * what each passed over, what is paused, and when a workspace was told that
 * nobody works (CR-186).
 */
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const taskAgents = sqliteTable(
  "task_agents",
  {
    ...scopeColumns(),
    /** A `wrk_` id. */
    id: text("id").primaryKey(),
    /** Its place among the workspace's agents: "Agent 7". */
    number: integer("number").notNull(),
    name: text("name").notNull(),
    /** The person whose sign-in it works under. */
    userId: text("user_id").notNull(),
    /** The person and the request that made it: asked again, it gets the same number. */
    startKey: text("start_key").notNull(),
    tools: text("tools", { mode: "json" }).$type<string[]>().notNull(),
    /** The types a person limits it to; null for all. */
    typeIds: text("type_ids", { mode: "json" }).$type<string[]>(),
    /** Failures since its last accepted result. */
    failures: integer("failures").notNull(),
    pausedAt: integer("paused_at"),
    /** Who paused it: a user id, or null for Zorli after too many failures. */
    pausedBy: text("paused_by"),
    lastSeenAt: integer("last_seen_at").notNull(),
    /** Started by its app's schedule and not by a person (CR-253). */
    scheduled: integer("scheduled", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("task_agents_number").on(table.workspaceId, table.number),
    uniqueIndex("task_agents_start").on(table.workspaceId, table.startKey),
    index("task_agents_seen").on(table.workspaceId, table.lastSeenAt),
    index("task_agents_scheduled").on(table.workspaceId, table.scheduled, table.lastSeenAt),
  ],
);

export const taskSkips = sqliteTable(
  "task_skips",
  {
    ...scopeColumns(),
    taskId: text("task_id").notNull(),
    agentId: text("agent_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.agentId, table.taskId] }),
    index("task_skips_workspace").on(table.workspaceId, table.agentId, table.taskId),
  ],
);

export const taskPauses = sqliteTable(
  "task_pauses",
  {
    ...scopeColumns(),
    /** `workspace`, a user id, or a `tty_` id. */
    scope: text("scope").notNull(),
    /** Who paused it: a user id, or null for Zorli after several agents failed. */
    pausedBy: text("paused_by"),
  },
  (table) => [uniqueIndex("task_pauses_workspace_scope").on(table.workspaceId, table.scope)],
);

export const taskAlerts = sqliteTable(
  "task_alerts",
  {
    ...scopeColumns(),
    /** What was told; `unattended`: work waits and no agent asks for it. */
    kind: text("kind").$type<"unattended">().notNull(),
    toldAt: integer("told_at").notNull(),
  },
  (table) => [uniqueIndex("task_alerts_workspace_kind").on(table.workspaceId, table.kind)],
);
