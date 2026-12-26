/** Request and answer schemas of a persona's research beyond calibration (CR-121). */
import { RESEARCH_BATCH_MAX_COMPANIES } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { BATCH_STOP_REASONS, ITEM_OUTCOMES } from "../research/outcomes.ts";

export const researchInputSchema = z
  .strictObject({
    companyIds: z
      .array(z.string().regex(idPattern("co")))
      .min(1)
      .max(RESEARCH_BATCH_MAX_COMPANIES)
      .optional()
      .openapi({
        description: `The companies to research (at most ${String(RESEARCH_BATCH_MAX_COMPANIES)}). Left out: every company that still waits for research for the persona's current version, newest first, up to ${String(RESEARCH_BATCH_MAX_COMPANIES)}.`,
      }),
    untilDone: z.boolean().default(false).openapi({
      description:
        "Go on with the next waiting companies until none is left (CR-233). Companies added later are not taken, and it does nothing with `companyIds`.",
    }),
  })
  .openapi("ResearchCompaniesInput");

const count = z.number().int().nonnegative();

export const researchBatchSchema = z
  .object({
    id: z.string(),
    personaVersion: z.number().int(),
    status: z.enum(["running", "finished", "stopped"]).openapi({
      description:
        "`running` until every queued company is researched; `stopped` early, with `stopReason`.",
    }),
    stopReason: z.enum(BATCH_STOP_REASONS).nullable(),
    requestedAt: z.number().int(),
    finishedAt: z.number().int().nullable(),
    untilDone: z.boolean().openapi({
      description:
        "Goes on until no company waits: `counts` and `items` are the companies at hand, `startedBefore` and `skippedBefore` those before them.",
    }),
    startedBefore: count,
    skippedBefore: count,
    counts: z.object({
      queued: count,
      running: count,
      researched: count,
      failed: count,
      skipped: count,
      replaced: count,
      waiting: count,
    }),
    items: z.array(
      z.object({
        companyId: z.string(),
        name: z.string().nullable(),
        domain: z.string().nullable(),
        outcome: z.enum(ITEM_OUTCOMES).openapi({
          description:
            "Where it stands. `replaced`: researched again since, by a later request, and how this run ended was not saved (requests made before CR-179 only). `waiting`: a task for the workspace's agents (CR-185).",
        }),
        reason: z.string().nullable().openapi({
          description:
            "Why it was skipped (`not_found`, `do_not_contact`, `running`, `researched`, or the batch's stop reason), why its run failed, or why its research is thin.",
        }),
      }),
    ),
  })
  .openapi("ResearchBatch");

export const personaResearchSchema = z
  .object({
    personaId: z.string(),
    personaVersion: z.number().int().openapi({ description: "The persona's current version." }),
    waiting: count.openapi({
      description: `Companies that still wait for research for this version (at most ${String(RESEARCH_BATCH_MAX_COMPANIES)}).`,
    }),
    waitingMore: z.boolean().openapi({ description: "More companies wait than `waiting` says." }),
    perRequest: count.openapi({ description: "Most companies one request researches." }),
    batch: researchBatchSchema.nullable().openapi({
      description: "The persona's latest research request, or null before the first.",
    }),
  })
  .openapi("PersonaResearch");
