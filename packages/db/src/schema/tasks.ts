/**
 * Tasks a workspace's agents do (CR-185, docs/REFERENCE.md, Tasks).
 * - `task_types`, `task_type_versions`: kinds of work, as data. A change
 *   adds a version; a task in progress keeps the one it was taken with.
 * - `tasks`: one row per piece of work. It is taken in one statement, so two
 *   agents never get the same one. `attempt` goes up each time it is taken
 *   and stops late results; `version` goes up on every change, and with the
 *   history's key stops two changes at once.
 * - `task_history`: one line per change, never edited, written in the
 *   change's own batch.
 * - `task_agents`: each agent at work, though many share one person's sign-in.
 * - `task_skips`: the tasks an agent gave up, which it is not offered again.
 * - `task_links`: the tasks a task waits for, whose results it then gets.
 * - `task_pauses`: the workspace, a person or a type that is paused.
 * - `task_alerts`: when the workspace was last told that no agent is working.
 * Rules that add tasks are in `task-rules.ts`.
 */
import type {
  TaskAnswers,
  TaskApproval,
  TaskBlockReason,
  TaskField,
  TaskHistoryKind,
  TaskIfAwaitedFails,
  TaskPriority,
  TaskRewrite,
  TaskStatus,
} from "@ce/core/tasks";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const taskTypes = sqliteTable(
  "task_types",
  {
    ...scopeColumns(),
    /** A `tty_` id. */
    id: text("id").primaryKey(),
    /** The starter type it came from; for a workspace's own, its id. */
    key: text("key").notNull(),
    /** Its newest version. */
    version: integer("version").notNull(),
    /** When it was switched off; null while tasks of it can be made. */
    archivedAt: integer("archived_at"),
  },
  (table) => [uniqueIndex("task_types_workspace_key").on(table.workspaceId, table.key)],
);

export const taskTypeVersions = sqliteTable(
  "task_type_versions",
  {
    ...scopeColumns(),
    typeId: text("type_id").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    guide: text("guide").notNull(),
    fields: text("fields", { mode: "json" }).$type<TaskField[]>().notNull(),
    tools: text("tools", { mode: "json" }).$type<string[]>().notNull(),
    approval: text("approval").$type<TaskApproval>().notNull(),
    priority: text("priority").$type<Exclude<TaskPriority, "top">>().notNull(),
    holdMinutes: integer("hold_minutes").notNull(),
    paid: integer("paid", { mode: "boolean" }).notNull(),
    small: integer("small", { mode: "boolean" }).notNull(),
    /** Who saved it: a user id, or `system` for a starter type. */
    changedBy: text("changed_by").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.typeId, table.version] }),
    index("task_type_versions_workspace").on(table.workspaceId, table.typeId, table.version),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    ...scopeColumns(),
    /** A `tsk_` id. */
    id: text("id").primaryKey(),
    typeId: text("type_id").notNull(),
    /** The version of its type it is done by; it moves on with the type until work on it starts. */
    typeVersion: integer("type_version").notNull(),
    title: text("title").notNull(),
    details: text("details").notNull(),
    /** The task's own form, in place of its type's; null to use the type's. */
    fields: text("fields", { mode: "json" }).$type<TaskField[]>(),
    /** The draft it writes again on a person's words (CR-186); null for any other task. */
    rewrite: text("rewrite", { mode: "json" }).$type<TaskRewrite>(),
    /** The tools it needs, its type's among them; an agent without one is not offered it. */
    tools: text("tools", { mode: "json" }).$type<string[]>().notNull(),
    /** What it is about; each may be null. */
    companyId: text("company_id"),
    contactId: text("contact_id"),
    threadId: text("thread_id"),
    /** The mailbox whose mail it uses; only people who may read that mailbox see it. */
    mailboxId: text("mailbox_id"),
    /** The prospect's message it reads or answers; null for every other kind of work. */
    messageId: text("message_id"),
    /** The research run it belongs to (a `cor_` id); null for every other kind of work. */
    runId: text("run_id"),
    /** The task type it suggests a change to; null for every other kind of work. */
    aboutTypeId: text("about_type_id"),
    /** Whether the mailbox's owner is told when it is not done in time; false once they were. */
    tellLate: integer("tell_late", { mode: "boolean" }).notNull().default(false),
    /** The rule that added it; null when nobody's rule did. */
    ruleId: text("rule_id"),
    /** Whether a person must say yes before it starts; false once they did. */
    askFirst: integer("ask_first", { mode: "boolean" }).notNull().default(false),
    /** The person a rule adds it for, in place of an agent. */
    assigneeId: text("assignee_id"),
    /** The same work has the same key; one unfinished task per key. */
    workKey: text("work_key").notNull(),
    /** Whether a prospect will see the result; then a person always approves it. */
    forProspect: integer("for_prospect", { mode: "boolean" }).notNull(),
    needsApproval: integer("needs_approval", { mode: "boolean" }).notNull(),
    /** From its type when it is made or changed: what taking it needs to know. */
    holdMs: integer("hold_ms").notNull(),
    small: integer("small", { mode: "boolean" }).notNull(),
    paid: integer("paid", { mode: "boolean" }).notNull(),
    status: text("status").$type<TaskStatus>().notNull(),
    blockedReason: text("blocked_reason").$type<TaskBlockReason>(),
    /** Whether it stands still until a person acts. */
    needsPerson: integer("needs_person", { mode: "boolean" }).notNull(),
    /** Its stored order: TASK_PRIORITIES by place, then due time, then age. */
    priority: integer("priority").notNull(),
    /** Whether a person set the priority, so a change to the type leaves it. */
    priorityChosen: integer("priority_chosen", { mode: "boolean" }).notNull(),
    dueAt: integer("due_at"),
    /** `dueAt`, or the largest whole number for none, so that "none" sorts last. */
    dueOrder: integer("due_order").notNull(),
    /** Up by one each time it is taken; a result with an older number is refused. */
    attempt: integer("attempt").notNull(),
    /** Up by one on every change; the history has one line for each. */
    version: integer("version").notNull(),
    /** The change that made this version: finds the row again inside one batch. */
    changeId: text("change_id").notNull(),
    /** Failed attempts, results that needed fixing, and waits for a service; a person's retry clears them. */
    failures: integer("failures").notNull(),
    tries: integer("tries").notNull(),
    waits: integer("waits").notNull(),
    /** Who has it; null when nobody does. */
    agentId: text("agent_id"),
    /** The person doing it themselves, while `blocked_reason` is `person`. */
    personId: text("person_id"),
    /** Who had it last; that agent may still finish it if nobody took it since. */
    lastAgentId: text("last_agent_id"),
    /** The agent's own number of the request that took it: asked again, it gets the same task. */
    takeKey: text("take_key"),
    takenAt: integer("taken_at"),
    /** When Zorli acts by itself: a hold ends, a wait is over, a Low task moves up. Null for never. */
    wakeAt: integer("wake_at"),
    /** The answers accepted so far. */
    answers: text("answers", { mode: "json" }).$type<TaskAnswers>().notNull(),
    /** The last agent's note: information for the next one, never an instruction. */
    agentNote: text("agent_note"),
    /** What a person asked to change, or answered. */
    personNote: text("person_note"),
    /** Who made it: a user id, and whether through an agent. */
    createdBy: text("created_by").notNull(),
    createdByAgent: integer("created_by_agent", { mode: "boolean" }).notNull(),
    finishedAt: integer("finished_at"),
  },
  (table) => [
    index("tasks_order").on(
      table.workspaceId,
      table.status,
      table.priority,
      table.dueOrder,
      table.createdAt,
      table.id,
    ),
    index("tasks_workspace_updated").on(table.workspaceId, table.status, table.updatedAt, table.id),
    uniqueIndex("tasks_work_unfinished")
      .on(table.workspaceId, table.workKey)
      .where(sql`status in ('open', 'taken', 'blocked', 'review')`),
    index("tasks_work_done").on(table.workspaceId, table.workKey, table.finishedAt),
    uniqueIndex("tasks_take_key").on(table.workspaceId, table.takeKey),
    index("tasks_agent").on(table.workspaceId, table.agentId),
    index("tasks_change").on(table.workspaceId, table.changeId),
    index("tasks_type").on(table.workspaceId, table.typeId, table.status),
    index("tasks_type_finished").on(table.workspaceId, table.typeId, table.finishedAt),
    index("tasks_company").on(table.workspaceId, table.companyId),
    index("tasks_contact").on(table.workspaceId, table.contactId),
    index("tasks_run").on(table.workspaceId, table.runId),
    index("tasks_thread").on(table.workspaceId, table.threadId),
    index("tasks_open_age")
      .on(table.workspaceId, table.createdAt)
      .where(sql`status = 'open'`),
    index("tasks_wake")
      .on(table.wakeAt)
      .where(sql`wake_at is not null`),
  ],
);

export const taskHistory = sqliteTable(
  "task_history",
  {
    ...scopeColumns(),
    taskId: text("task_id").notNull(),
    /** The task's version this line made. */
    version: integer("version").notNull(),
    kind: text("kind").$type<TaskHistoryKind>().notNull(),
    typeId: text("type_id").notNull(),
    /** The task's mailbox, so that a closed mailbox's text is left out of an export here too. */
    mailboxId: text("mailbox_id"),
    attempt: integer("attempt").notNull(),
    /** Who did it: an agent, a person, or (both null) Zorli. */
    agentId: text("agent_id"),
    userId: text("user_id"),
    note: text("note"),
    /** Whether it was a failed attempt. */
    failed: integer("failed", { mode: "boolean" }).notNull(),
    /** The whole result, on the lines that hand one in: a reopened task keeps the earlier one here. */
    answers: text("answers", { mode: "json" }).$type<TaskAnswers>(),
    /** Codes and field names that explain the line, never what a field says. */
    data: text("data", { mode: "json" }).$type<Record<string, string | number | string[]>>(),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.version] }),
    index("task_history_workspace").on(table.workspaceId, table.taskId, table.version),
    index("task_history_type").on(table.workspaceId, table.typeId, table.createdAt),
    index("task_history_agent").on(table.workspaceId, table.agentId, table.createdAt),
  ],
);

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
  },
  (table) => [
    uniqueIndex("task_agents_number").on(table.workspaceId, table.number),
    uniqueIndex("task_agents_start").on(table.workspaceId, table.startKey),
    index("task_agents_seen").on(table.workspaceId, table.lastSeenAt),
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

export const taskLinks = sqliteTable(
  "task_links",
  {
    ...scopeColumns(),
    /** The task that waits. */
    taskId: text("task_id").notNull(),
    /** The task it waits for. */
    waitsForId: text("waits_for_id").notNull(),
    ifItFails: text("if_it_fails").$type<TaskIfAwaitedFails>().notNull(),
    /** When it goes on without the result; null to wait as long as it takes. */
    goOnAt: integer("go_on_at"),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.waitsForId] }),
    index("task_links_workspace").on(table.workspaceId, table.taskId),
    index("task_links_waits_for").on(table.workspaceId, table.waitsForId),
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
