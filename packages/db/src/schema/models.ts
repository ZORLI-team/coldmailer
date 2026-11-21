/**
 * The model layer (F-026, built by T-032). `model_profiles` holds which
 * provider and model a task uses at one level: the instance (workspace_id
 * null), a workspace, or one of its campaigns, mailboxes or members. Its
 * key is the slot `level:scope:task` (`@ce/core/models`). Keys for outside
 * providers live in the vault, never here.
 *
 * `model_usage` records every model call: tokens, latency, the profile it
 * resolved to, the prompt version and the estimated cost in micro-dollars
 * (AC-F026-3). `model_spend` adds each call to its workspace's month and
 * task, so a spend cap is checked by reading a few rows.
 */
import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const LEVELS = ["campaign", "mailbox", "member", "workspace", "instance"] as const;
const RESOLVED_LEVELS = ["request", ...LEVELS, "default"] as const;
const KEY_SOURCES = ["platform", "workspace", "instance"] as const;
const OUTCOMES = ["ok", "failed", "invalid_output"] as const;
export type ModelUsageOutcome = (typeof OUTCOMES)[number];

export const modelProfiles = sqliteTable(
  "model_profiles",
  {
    ...scopeColumns(),
    /** `level:scope:task`, unique in its workspace (or the instance). */
    slot: text("slot").notNull(),
    level: text("level", { enum: LEVELS }).notNull(),
    /** The `cmp_`, `mbx_` or member id it applies to; null at the workspace and the instance. */
    scopeId: text("scope_id"),
    /** A task of `MODEL_TASKS`, or null for every task. */
    task: text("task"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    /** JSON array of capabilities. */
    capabilities: text("capabilities", { mode: "json" }).$type<string[]>().notNull(),
    keySource: text("key_source", { enum: KEY_SOURCES }).notNull(),
    temperature: real("temperature"),
    maxTokens: integer("max_tokens"),
    /** JSON `{ inputUsdPerMillion, outputUsdPerMillion }`, or null for the catalog's price. */
    pricing: text("pricing", { mode: "json" }).$type<{
      inputUsdPerMillion: number;
      outputUsdPerMillion: number;
    }>(),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [
    uniqueIndex("model_profiles_workspace_slot").on(table.workspaceId, table.slot),
    uniqueIndex("model_profiles_instance_slot")
      .on(table.slot)
      .where(sql`${table.workspaceId} is null`),
  ],
);

export const modelUsage = sqliteTable(
  "model_usage",
  {
    ...scopeColumns(),
    id: integer("id").primaryKey({ autoIncrement: true }),
    task: text("task").notNull(),
    /** The level the profile came from; `default` for the built-in Workers AI default. */
    level: text("level", { enum: RESOLVED_LEVELS }).notNull(),
    /** The stored profile's slot, or null for a request's own profile and the default. */
    slot: text("slot"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    keySource: text("key_source", { enum: KEY_SOURCES }).notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    /** Estimated cost in micro-dollars (millionths of a US dollar). */
    costMicros: integer("cost_micros").notNull(),
    /** The prompt file's version the caller named (CL-AI-02). */
    promptVersion: text("prompt_version").notNull(),
    outcome: text("outcome", { enum: OUTCOMES }).notNull(),
    errorCode: text("error_code"),
    /** Who the call ran for, when a person asked for it. */
    actor: text("actor"),
    correlationId: text("correlation_id").notNull(),
  },
  (table) => [index("model_usage_workspace_created").on(table.workspaceId, table.createdAt)],
);

export const modelSpend = sqliteTable(
  "model_spend",
  {
    ...scopeColumns(),
    /** The UTC month, `YYYY-MM`. */
    period: text("period").notNull(),
    task: text("task").notNull(),
    calls: integer("calls").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    costMicros: integer("cost_micros").notNull(),
  },
  (table) => [
    uniqueIndex("model_spend_workspace_period_task").on(
      table.workspaceId,
      table.period,
      table.task,
    ),
  ],
);
