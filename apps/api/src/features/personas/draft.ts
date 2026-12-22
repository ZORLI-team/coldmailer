/**
 * A first persona drafted from an offer (CR-151), so a new workspace can go
 * from its website's address to a persona it corrects instead of an empty
 * form. The model runner (task `research`, CL-AI-01) answers in a fixed
 * shape, asked again once and then failed (CL-AI-03); nothing is saved until
 * a person saves it.
 */
import {
  FIT_THRESHOLD_DEFAULT,
  NAME_MAX_CHARACTERS,
  PERSONA_LIST_ITEMS_MAX,
  PERSONA_TEXT_MAX_CHARACTERS,
  PERSONA_WHY_MAX_CHARACTERS,
  RESEARCH_MAX_PAGES,
} from "@ce/core/constants";
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { z } from "zod";
import type { ModelRunner } from "../models/index.ts";
import { PERSONA_ERRORS } from "./errors.ts";
import { SENIORITY_LEVELS, type ListPart, type PersonaContent } from "./model.ts";
import {
  PERSONA_DRAFT_PROMPT_VERSION,
  PERSONA_DRAFT_SYSTEM,
  personaDraftUserMessage,
} from "./prompts/persona-draft-v1.ts";

/** What the draft rests on: the offer's own words, saved or still a draft. */
export interface PersonaOfferBrief {
  readonly name: string;
  readonly oneLiner: string;
  readonly valueProps: readonly string[];
  readonly proofPoints: readonly string[];
}

const values = z
  .array(z.string().trim().max(PERSONA_TEXT_MAX_CHARACTERS))
  .max(PERSONA_LIST_ITEMS_MAX);
const why = z.string().trim().max(PERSONA_WHY_MAX_CHARACTERS).nullable();
const part = z.object({ values, why });
const staff = z.number().int().nonnegative().nullable();

export const personaDraftAnswerSchema = z.object({
  name: z.string().trim().min(1).max(NAME_MAX_CHARACTERS),
  titles: part.refine((titles) => titles.values.some((title) => title !== "")),
  seniority: z.object({
    values: z.array(z.enum(SENIORITY_LEVELS)).max(PERSONA_LIST_ITEMS_MAX),
    why,
  }),
  companies: z.object({
    industries: values,
    employees_min: staff,
    employees_max: staff,
    locations: values,
    why,
  }),
  signals: part,
  keywords: part,
  pains: part,
  disqualifiers: part,
});
export type PersonaDraftAnswer = z.output<typeof personaDraftAnswerSchema>;

const kept = (list: readonly string[]) => list.filter((value) => value !== "");
const noteOf = (note: string | null) => (note === "" ? null : note);
const listOf = (given: PersonaDraftAnswer["titles"]): ListPart => ({
  values: kept(given.values),
  why: noteOf(given.why),
});

/** The model's answer as persona content, tied to no offer yet and with the default research rules. */
export function personaContentOf(answer: PersonaDraftAnswer): PersonaContent {
  const { industries, locations, employees_min: least, employees_max: most } = answer.companies;
  // A range the wrong way round is read the right way round.
  const swapped = least !== null && most !== null && least > most;
  return {
    name: answer.name,
    offerId: null,
    titles: listOf(answer.titles),
    seniority: {
      values: [...new Set(answer.seniority.values)],
      why: noteOf(answer.seniority.why),
    },
    companies: {
      industries: kept(industries),
      employeesMin: swapped ? most : least,
      employeesMax: swapped ? least : most,
      locations: kept(locations),
      why: noteOf(answer.companies.why),
    },
    signals: listOf(answer.signals),
    keywords: listOf(answer.keywords),
    negatives: { values: [], why: null },
    pains: listOf(answer.pains),
    disqualifiers: listOf(answer.disqualifiers),
    research: {
      pages: [],
      maxPages: RESEARCH_MAX_PAGES,
      fitThreshold: FIT_THRESHOLD_DEFAULT,
      why: null,
    },
  };
}

export interface PersonaDraftContext {
  readonly runner: ModelRunner;
  readonly workspaceId: Id<"ws">;
  readonly actor: string;
  readonly correlationId: string;
}

/** A persona drafted from `offer`; not saved. */
export async function draftPersona(
  context: PersonaDraftContext,
  offer: PersonaOfferBrief,
): Promise<PersonaContent> {
  try {
    const answer = await context.runner.structured(
      {
        workspaceId: context.workspaceId,
        task: "research",
        promptVersion: PERSONA_DRAFT_PROMPT_VERSION,
        scope: { memberId: context.actor },
        actor: context.actor,
        correlationId: context.correlationId,
      },
      {
        messages: [
          { role: "system", content: PERSONA_DRAFT_SYSTEM },
          { role: "user", content: personaDraftUserMessage(offer) },
        ],
        schemaName: "persona_draft",
        schema: personaDraftAnswerSchema,
      },
    );
    return personaContentOf(answer.value);
  } catch (error) {
    if (isAppError(error) && error.kind === "permanent")
      throw new AppError(PERSONA_ERRORS.draftFailed, {
        details: { reason: error.code },
        cause: error,
      });
    throw error;
  }
}
