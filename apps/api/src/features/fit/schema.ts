/**
 * The model's fit answer (AC-F038-2), validated by the model runner (an
 * invalid answer is asked again once, then fails: CL-AI-03): a whole score
 * from 0 to FIT_SCORE_MAX and a one-line reason, cut to
 * FIT_REASON_MAX_CHARACTERS.
 */
import { FIT_REASON_MAX_CHARACTERS, FIT_SCORE_MAX } from "@ce/core/constants";
import { z } from "zod";

export const fitAnswerSchema = z.object({
  score: z.number().int().min(0).max(FIT_SCORE_MAX),
  reason: z
    .string()
    .transform((text) => text.replace(/\s+/g, " ").trim().slice(0, FIT_REASON_MAX_CHARACTERS))
    .pipe(z.string().min(1)),
});
export type FitAnswer = z.output<typeof fitAnswerSchema>;
