/**
 * Fit scoring's event (F-038, built by T-049), spread into
 * `MAIL_EVENT_CATALOG` by `catalog.ts`. `company.scored` says where a
 * company landed for a persona version: accepted or rejected, by a hard
 * rule (no score), the model's score against the persona's threshold, or a
 * person moving a rejected company back. The reason stays in the fit row,
 * never in the event. Subject: `company:<id>`. Topic: `research`.
 */
import { z } from "zod";
import { FIT_SCORE_MAX } from "../constants/index.ts";
import { defineEvent } from "../events/define.ts";
import { idSchema } from "../ids/index.ts";
import { FIT_SOURCES } from "./decide.ts";
import { FIT_TURN_AWAY_RULES } from "./rules.ts";

const score = z.number().int().min(0).max(FIT_SCORE_MAX);

export const FIT_EVENTS = Object.freeze({
  /** A company was scored for a persona version, or moved back by a person. */
  companyScored: defineEvent(
    "company.scored",
    1,
    z.strictObject({
      companyId: idSchema("co"),
      personaId: idSchema("prs"),
      personaVersion: z.number().int().positive(),
      /** The research run that scored it; null when a person moved it back. */
      runId: idSchema("cor").nullable(),
      status: z.enum(["accepted", "rejected"]),
      source: z.enum(FIT_SOURCES),
      /** The model's score, or null when a hard rule decided. */
      score: score.nullable(),
      threshold: score,
      rule: z.enum(FIT_TURN_AWAY_RULES).nullable(),
    }),
    { topic: "research" },
  ),
});
