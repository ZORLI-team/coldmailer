/**
 * The research events (F-037), made as the catalog defines them: subject
 * `company:<id>`, the run's ids, who started it as the actor (so
 * `research.completed` tells them), and the run's correlation id.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { IdFactory } from "@ce/core/ids";
import type { ResearchRunParams } from "./params.ts";

export const RESEARCH_THIN_REASONS = Object.freeze([
  "blocked_by_robots",
  "blocked",
  "unreachable",
  "little_text",
  "no_evidence",
] as const);
export type ThinReason = (typeof RESEARCH_THIN_REASONS)[number];

export const RESEARCH_FAILURE_REASONS = Object.freeze([
  "workspace_archived",
  "model_failed",
  "not_started",
  "not_found",
  "error",
  "no_credits",
  "task_cancelled",
  "switched_off",
] as const);
export type FailureReason = (typeof RESEARCH_FAILURE_REASONS)[number];

export interface EventClock {
  readonly newId: IdFactory;
  readonly now: () => number;
}

export function researchEvent(
  clock: EventClock,
  type: "research.started" | "research.handed_over" | "research.completed" | "research.failed",
  params: ResearchRunParams,
  extra: Record<string, unknown> = {},
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: params.workspaceId,
      subject: `company:${params.companyId}`,
      actor: params.actor,
      correlationId: params.correlationId,
      causationId: null,
      payload: {
        companyId: params.companyId,
        personaId: params.personaId,
        personaVersion: params.personaVersion,
        runId: params.runId,
        ...extra,
      },
    },
    { newId: clock.newId, now: clock.now },
  );
}
