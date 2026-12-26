/** Request and answer schemas of `/v1/fit` (F-038). */
import { fitScores } from "@ce/db";
import { FIT_REASON_MAX_CHARACTERS, FIT_SCORE_MAX } from "@ce/core/constants";
import { FIT_TURN_AWAY_RULES, FIT_SOURCES, FIT_STATUSES } from "@ce/core/fit";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { REJECTED } from "../store.ts";

const COMPANY_ID = idPattern("co");

const PERSONA_ID = idPattern("prs");
export const companyParamsSchema = z.object({ companyId: z.string().regex(COMPANY_ID) });
export const personaQuerySchema = z.object({
  personaId: z.string().regex(PERSONA_ID).optional().openapi({
    description:
      "The persona whose fit is meant; the one last scored (or, to move back, last rejected) when left out.",
  }),
});

export const fitSchema = z
  .object({
    companyId: z.string(),
    personaId: z.string(),
    personaVersion: z.number().int(),
    runId: z.string().openapi({ description: "The research run that scored it." }),
    status: z.enum(FIT_STATUSES),
    source: z.enum(FIT_SOURCES).openapi({
      description:
        "Who decided: a hard rule (`rule` names it), the checked answers of the research (`answers`), or a person who moved it back; `model` on old scores.",
    }),
    score: z.number().int().min(0).max(FIT_SCORE_MAX).nullable(),
    threshold: z.number().int().min(0).max(FIT_SCORE_MAX),
    rule: z.enum(FIT_TURN_AWAY_RULES).nullable(),
    reason: z.string().max(FIT_REASON_MAX_CHARACTERS).openapi({
      description: "One plain line: why it was accepted, rejected or left unscored.",
    }),
    scoredAt: z.number().int(),
    movedBackBy: z.string().nullable(),
    movedBackAt: z.number().int().nullable(),
  })
  .openapi("FitScore");

export const rejectedFitSchema = fitSchema
  .extend({
    companyName: z.string().nullable(),
    companyDomain: z.string().nullable(),
    personaName: z
      .string()
      .nullable()
      .openapi({ description: "The persona's name, or null when it is private to someone else." }),
  })
  .openapi("RejectedCompany");

export const rejectedPageSchema = listAnswer("RejectedCompanies", rejectedFitSchema, z.string());

export const REJECTED_FIELDS = itemFields(rejectedFitSchema, {
  always: ["companyId", "personaId"],
  table: fitScores,
  columns: { companyName: [], companyDomain: [], personaName: [] },
});
export const rejectedQuerySchema = z.object(listQuery(REJECTED, REJECTED_FIELDS));
