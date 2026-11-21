/**
 * What the drafting model answers (docs/REFERENCE.md, Drafting context):
 * the body, the questions it answered with the layer it answered from, the
 * claims it makes with the labels they cite (E evidence, M a message, F an
 * offer fact or approved answer), the one next step and the questions it
 * could not answer. Validated by the model runner, which asks again once
 * and then fails (CL-AI-03); the checker then reads it against the context.
 */
import {
  DRAFT_BODY_MAX_CHARACTERS,
  DRAFT_CLAIMS_MAX,
  DRAFT_LINE_MAX_CHARACTERS,
  TRIAGE_LIST_MAX_ITEMS,
} from "@ce/core/constants";
import type { DraftAnswerDetails } from "@ce/db";
import { z } from "zod";
import { LAYER_KEYS } from "./context/layers.ts";

const label = z
  .string()
  .trim()
  .regex(/^[A-Z]\d{1,3}$/);
const line = z.string().trim().max(DRAFT_LINE_MAX_CHARACTERS);

export const draftAnswerSchema = z.object({
  body: z.string().trim().min(1).max(DRAFT_BODY_MAX_CHARACTERS),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
    .nullable(),
  next_step: line,
  questions: z
    .array(
      z.object({
        id: label,
        answered: z.boolean(),
        source_layer: z.enum(LAYER_KEYS).nullable(),
      }),
    )
    .max(TRIAGE_LIST_MAX_ITEMS),
  claims: z
    .array(
      z.object({
        text: line.min(1),
        about: z.enum(["prospect", "product"]),
        sources: z.array(label).max(DRAFT_CLAIMS_MAX),
      }),
    )
    .max(DRAFT_CLAIMS_MAX),
  unanswerable: z.array(line.min(1)).max(TRIAGE_LIST_MAX_ITEMS),
});
export type DraftAnswer = z.output<typeof draftAnswerSchema>;

/** The answer's parts a version row keeps, with the stored ids behind its labels. */
export function toDetails(
  answer: DraftAnswer,
  sources: Record<string, string>,
): DraftAnswerDetails {
  const cited = new Set(answer.claims.flatMap((claim) => claim.sources));
  return {
    language: answer.language,
    nextStep: answer.next_step,
    questions: answer.questions.map((question) => ({
      id: question.id,
      answered: question.answered,
      sourceLayer: question.source_layer,
    })),
    claims: answer.claims.map((claim) => ({ ...claim, sources: [...claim.sources] })),
    unanswerable: [...answer.unanswerable],
    sources: Object.fromEntries(Object.entries(sources).filter(([key]) => cited.has(key))),
  };
}
