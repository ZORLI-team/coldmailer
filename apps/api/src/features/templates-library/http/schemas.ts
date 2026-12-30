/** Request and answer schemas of `/v1/template-library` (F-035). */
import { z } from "@hono/zod-openapi";
import { PERSONA_TEXT_MAX_CHARACTERS, NAME_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { keySchema } from "../../goals/http/schemas.ts";
import { personaSchema } from "../../personas/http/schemas.ts";

const OFFER_ID = idPattern("ofr");
const RECORD_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const templateParamsSchema = z.object({
  id: z.string().regex(RECORD_ID).openapi({
    description: "The template's BuildBase record id, or a starter template's (CR-163).",
  }),
});

export const libraryQuerySchema = z.object({
  industry: z.string().trim().min(1).max(PERSONA_TEXT_MAX_CHARACTERS).optional().openapi({
    description: "Only this industry's templates (its playbook), compared without case.",
  }),
  goal: keySchema.optional().openapi({
    description: "Only templates for this goal, by its key, such as `partner`.",
  }),
});

const copyName = z
  .string()
  .trim()
  .min(1)
  .max(NAME_MAX_CHARACTERS)
  .nullable()
  .default(null)
  .openapi({
    description: "The copy's name; the template's when left out.",
  });

export const startPersonaSchema = z
  .strictObject({
    name: copyName,
    offerId: z.string().regex(OFFER_ID).nullable().default(null).openapi({
      description: "An offer of this workspace for the copy, or none.",
    }),
  })
  .openapi("StartPersonaTemplateInput");

export const startSequenceSchema = z
  .strictObject({ name: copyName })
  .openapi("StartSequenceTemplateInput");

const header = {
  id: z.string().openapi({
    description: "The template's BuildBase record id, or a starter template's (CR-163).",
  }),
  name: z.string(),
  description: z.string().nullable(),
  industry: z.string().nullable().openapi({
    description: "The industry whose playbook this template belongs to, or none.",
  }),
  goal: z.string().nullable().openapi({
    description: "The key of the goal it is for (`GET /v1/goals`); null when it suits any.",
  }),
};

export const personaTemplateSchema = z
  .object({
    ...header,
    kind: z.literal("persona"),
    persona: personaSchema.partial({ untitled: true }).pick({
      titles: true,
      seniority: true,
      companies: true,
      signals: true,
      keywords: true,
      negatives: true,
      pains: true,
      disqualifiers: true,
      research: true,
      untitled: true,
    }),
  })
  .openapi("PersonaTemplate");

export const sequenceTemplateSchema = z
  .object({
    ...header,
    kind: z.literal("sequence"),
    steps: z.array(
      z.object({
        delayDays: z.number().int().nonnegative(),
        subject: z.string().nullable(),
        body: z.string(),
      }),
    ),
  })
  .openapi("SequenceTemplate");

const listFields = {
  industries: z.array(z.string()).openapi({
    description: "Every industry the templates name: the playbooks on offer.",
  }),
  skipped: z.number().int().nonnegative().openapi({
    description: "Templates left out because they failed their check (an admin fixes them).",
  }),
};

export const personaTemplateListSchema = z
  .object({ items: z.array(personaTemplateSchema), ...listFields })
  .openapi("PersonaTemplateList");

export const sequenceTemplateListSchema = z
  .object({ items: z.array(sequenceTemplateSchema), ...listFields })
  .openapi("SequenceTemplateList");
