/** Request and answer schemas of `/v1/personas` (F-034). */
import { z } from "@hono/zod-openapi";
import { SITE_SIGNAL_CODES } from "@ce/core/site-signals";
import { anySignalSchema } from "../../site-signals/index.ts";
import {
  FIT_SCORE_MAX,
  FIT_THRESHOLD_DEFAULT,
  OWN_SIGNALS_MAX,
  PERSONA_LIST_ITEMS_MAX,
  PERSONA_TEXT_MAX_CHARACTERS,
  PERSONA_WHY_MAX_CHARACTERS,
  RESEARCH_MAX_PAGES,
} from "@ce/core/constants";
import { SENIORITY_LEVELS } from "../model.ts";
import { NAME_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { afterValue, listAnswer, pagingQuery, itemFields } from "../../../http/lists/index.ts";
import { RESOURCES } from "../../../platform/ownership/index.ts";
import { archivedQuery } from "../../archiving/query.ts";

const PERSONA_ID = idPattern("prs");
const OFFER_ID = idPattern("ofr");

export const personaParamsSchema = z.object({ id: z.string().regex(PERSONA_ID) });
/** By id, across your own personas and the shared ones. */
export const PERSONAS = { ...RESOURCES, legacy: afterValue("after", z.string().regex(PERSONA_ID)) };
export const versionQuerySchema = z.object({
  version: z.coerce.number().int().positive().optional().openapi({
    description: "A version to read; the current one by default.",
  }),
});

const value = z.string().trim().min(1).max(PERSONA_TEXT_MAX_CHARACTERS);
const values = z.array(value).max(PERSONA_LIST_ITEMS_MAX);
/**
 * A why note: blank means none. `overwrite`, not `transform`, so the schema
 * stays representable as JSON Schema: the MCP tools publish it (CR-113).
 */
const why = z
  .string()
  .trim()
  .max(PERSONA_WHY_MAX_CHARACTERS)
  .nullable()
  .overwrite((text) => (text === "" ? null : text))
  .openapi({ description: "Why this part is what it is, in a sentence or two." });

const listPart = (description: string) => z.strictObject({ values, why }).openapi({ description });

const employees = z.number().int().nonnegative().nullable();

const companiesPart = z
  .strictObject({
    industries: values,
    employeesMin: employees.openapi({ description: "Fewest staff; null for no floor." }),
    employeesMax: employees.openapi({ description: "Most staff; null for no ceiling." }),
    locations: values.openapi({ description: "Countries or regions." }),
    why,
  })
  .refine(
    (part) =>
      part.employeesMin === null ||
      part.employeesMax === null ||
      part.employeesMin <= part.employeesMax,
    { error: "the fewest staff is more than the most", path: ["employeesMax"] },
  )
  .openapi({ description: "Which companies fit." });

const researchPart = z
  .strictObject({
    pages: values.openapi({
      description: "The pages research looks for, such as the careers page.",
    }),
    maxPages: z.number().int().min(1).max(RESEARCH_MAX_PAGES).default(RESEARCH_MAX_PAGES),
    fitThreshold: z.number().int().min(0).max(FIT_SCORE_MAX).default(FIT_THRESHOLD_DEFAULT),
    why,
  })
  .openapi({
    description: "How research reads each company, and the fit score that qualifies it.",
  });

const seniorityPart = z
  .strictObject({ values: z.array(z.enum(SENIORITY_LEVELS)).max(SENIORITY_LEVELS.length), why })
  .refine((part) => new Set(part.values).size === part.values.length, {
    error: "a level is listed twice",
    path: ["values"],
  })
  .openapi({ description: "Seniority levels to write to." });

const signalCodes = z.array(anySignalSchema).max(SITE_SIGNAL_CODES.length + OWN_SIGNALS_MAX);

const siteSignalsPart = z
  .strictObject({
    required: signalCodes.default([]).openapi({
      description:
        "Codes a company's pages must show; one whose pages were read and lacked it is turned away.",
    }),
    excluded: signalCodes.default([]).openapi({
      description: "Codes a company's pages must not show; one that shows it is turned away.",
    }),
    boosted: signalCodes.default([]).openapi({
      description: "Codes that add SITE_SIGNAL_BOOST_POINTS each to the fit score when shown.",
    }),
    why,
  })
  .refine(
    (part) => {
      const all = [...part.required, ...part.excluded, ...part.boosted];
      return new Set(all).size === all.length;
    },
    { error: "a signal is listed twice", path: ["required"] },
  )
  .openapi({
    description:
      "How fit scoring uses site signals (CR-141), by code from the catalog or by the id of a signal the workspace defined (CR-180). Left out of a new version, the previous version's rules are kept.",
  });

export const personaInputSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1)
      .max(NAME_MAX_CHARACTERS)
      .openapi({ example: "Agency finance lead" }),
    offerId: z.string().regex(OFFER_ID).nullable().openapi({
      description: "The offer this persona is for (an offer in the workspace), or null.",
    }),
    titles: listPart("Job titles to write to."),
    seniority: seniorityPart,
    companies: companiesPart,
    signals: listPart("Buying signals: what suggests a company needs the offer now."),
    keywords: listPart("Words that mark a fitting company on its own pages."),
    negatives: listPart("Negative keywords: words that mark a company that does not fit."),
    pains: listPart("The problems the offer solves for these people."),
    disqualifiers: listPart("Skip when: what rules a company out."),
    research: researchPart,
    siteSignals: siteSignalsPart.optional(),
    mustHaves: listPart(
      "What a company must have, each as a short statement a page could show, such as `Sells online`. Left out of a new version, the previous version's are kept.",
    ).optional(),
    untitled: z.boolean().optional().openapi({
      description:
        "True: people whose job title no page gives fit too, such as the author of an article. Left out of a new version, the previous version's is kept.",
    }),
  })
  .openapi("PersonaInput");

export const createPersonaSchema = personaInputSchema
  .extend({
    scope: z.enum(["personal", "shared"]).default("personal").openapi({
      description: "personal: only you see it (the default); shared: everyone in the workspace.",
    }),
  })
  .openapi("NewPersonaInput");

export const personaVersionInputSchema = personaInputSchema
  .extend({
    version: z.number().int().positive().openapi({
      description: "The version you edited; a newer one answers 409 `persona.version_changed`.",
    }),
  })
  .openapi("PersonaVersionInput");

const listShape = z.object({ values: z.array(z.string()), why: z.string().nullable() });

const offerRef = z
  .object({ id: z.string(), name: z.string().nullable() })
  .nullable()
  .openapi({ description: "The offer this persona is for; its name is null when it is gone." });

const sharing = {
  scope: z.enum(["personal", "shared"]).openapi({
    description: "personal: only its owner sees it; shared: everyone in the workspace.",
  }),
  mine: z.boolean().openapi({ description: "Whether you own it (and may share or un-share it)." }),
};

export const personaSchema = z
  .object({
    id: z.string(),
    version: z.number().int().positive().openapi({ description: "The current version." }),
    contentVersion: z.number().int().positive().openapi({
      description: "The version this content belongs to.",
    }),
    name: z.string(),
    offer: offerRef,
    titles: listShape,
    seniority: z.object({ values: z.array(z.enum(SENIORITY_LEVELS)), why: z.string().nullable() }),
    companies: z.object({
      industries: z.array(z.string()),
      employeesMin: z.number().int().nullable(),
      employeesMax: z.number().int().nullable(),
      locations: z.array(z.string()),
      why: z.string().nullable(),
    }),
    signals: listShape,
    keywords: listShape,
    negatives: listShape,
    pains: listShape,
    disqualifiers: listShape,
    research: z.object({
      pages: z.array(z.string()),
      maxPages: z.number().int(),
      fitThreshold: z.number().int(),
      why: z.string().nullable(),
    }),
    siteSignals: z
      .object({
        required: z.array(z.string()),
        excluded: z.array(z.string()),
        boosted: z.array(z.string()),
        why: z.string().nullable(),
      })
      .openapi({
        description: "How fit scoring uses site signals (CR-141); empty lists when none.",
      }),
    mustHaves: listShape.openapi({ description: "What a company must have (CR-185)." }),
    untitled: z.boolean().openapi({
      description: "Whether people whose job title nobody knows fit too (CR-255).",
    }),
    ...sharing,
    savedBy: z.string().openapi({ description: "Who saved this version." }),
    savedAt: z.number().int(),
    createdAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("Persona");

export const personaSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.number().int().positive(),
    offer: offerRef,
    ...sharing,
    updatedAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("PersonaSummary");

export const personaPageSchema = listAnswer("PersonaPage", personaSummarySchema, z.string());

export const PERSONA_FIELDS = itemFields(personaSummarySchema);
export const personasQuerySchema = z.object({
  ...pagingQuery(PERSONAS),
  ...archivedQuery,
  ...PERSONA_FIELDS.query,
});
