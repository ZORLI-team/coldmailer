/**
 * What the angle writer answers (AC-F040-1), validated by the model runner
 * (an invalid answer is asked again once, then fails: CL-AI-03): the use
 * case and the pain hypothesis, the text of each AI slot of the first
 * email, and every claim the email makes, about the prospect or about the
 * product, with the labels it cites and the exact words it rests on. The
 * checker then reads it against the context (AC-F040-2, AC-F040-3).
 */
import {
  ANGLE_CLAIMS_MAX,
  ANGLE_SLOT_MAX_CHARACTERS,
  ANGLE_SLOTS_MAX,
  ANGLE_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import { SLOT_NAME_PATTERN } from "@ce/core/templates";
import { z } from "zod";

const line = z.string().trim().min(1).max(ANGLE_TEXT_MAX_CHARACTERS);
const label = z
  .string()
  .trim()
  .regex(/^[A-Z]\d{1,3}$/);

export const angleAnswerSchema = z.object({
  use_case: line,
  pain: line,
  slots: z
    .array(
      z.object({
        name: z.string().trim().regex(SLOT_NAME_PATTERN),
        text: z.string().trim().max(ANGLE_SLOT_MAX_CHARACTERS),
      }),
    )
    .max(ANGLE_SLOTS_MAX),
  claims: z
    .array(
      z.object({
        text: line,
        about: z.enum(["prospect", "product"]),
        sources: z
          .array(
            z.object({
              label,
              quote: z.string().trim().max(ANGLE_SLOT_MAX_CHARACTERS),
            }),
          )
          .max(ANGLE_CLAIMS_MAX),
      }),
    )
    .max(ANGLE_CLAIMS_MAX),
});
export type AngleAnswer = z.output<typeof angleAnswerSchema>;
