/**
 * Personas (T-089, CR-112): who the workspace writes to, read and written
 * through `/v1/personas` as the person, and the template library's personas.
 * None sends email.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { PERSONA_FIELDS, personaInputSchema } from "../../features/personas/http/schemas.ts";
import { startPersonaSchema } from "../../features/templates-library/http/schemas.ts";
import { archivedField, defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { idOf } from "./offers.ts";
import { pageFields, pageQuery } from "./page.ts";

const PERSONA_ID = idPattern("prs");
/** A template's BuildBase record id. */
export const templateId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .describe("The template's id, from the template list.");

const personaId = z.string().regex(PERSONA_ID).describe("The persona's id, from list_personas.");
const goal = z
  .string()
  .trim()
  .min(1)
  .optional()
  .describe(
    "Only templates for this goal, such as `partner` or `mention`: `manage_goals` lists them.",
  );
const industry = z.string().trim().min(1).optional().describe("Only this industry's templates.");

export const listPersonasTool = defineOutreachTool({
  name: "list_personas",
  title: "List personas",
  description: "Lists the personas you may see (your own and the shared ones), a page at a time.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    ...pageFields(PERSONA_FIELDS),
    archived: archivedField,
  }),
  run: ({ archived, ...page }, api) => api.get("/v1/personas", { archived, ...pageQuery(page) }),
});

export const getPersonaTool = defineOutreachTool({
  name: "get_persona",
  title: "Read a persona",
  description:
    "Reads a persona at its current (or a named) version: titles, seniority, which companies fit, signals, keywords, pains, disqualifiers and how research scores fit.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    personaId,
    version: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("A version; the current one by default."),
  }),
  run: async ({ personaId: id, version }, api) =>
    linked(await api.get(`/v1/personas/${id}`, { version }), api.appUrl(APP_PATHS.persona(id))),
});

export const createPersonaTool = defineOutreachTool({
  name: "create_persona",
  title: "Create a persona",
  description:
    "Creates a persona (its version 1) from every field, personal unless shared. Write it from what the offer says (get_offer) and show it to the person before you save it, or start from a ready-made one with start_persona_from_template. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    persona: personaInputSchema,
    scope: z
      .enum(["personal", "shared"])
      .optional()
      .describe("personal (the default): only you see it; shared: everyone in the workspace."),
  }),
  run: async ({ persona, scope }, api) => {
    const answer = await api.send("POST", "/v1/personas", {
      ...persona,
      scope: scope ?? "personal",
    });
    return linked(answer, api.appUrl(APP_PATHS.persona(idOf(answer))));
  },
});

export const updatePersonaTool = defineOutreachTool({
  name: "update_persona",
  title: "Save a new version of a persona",
  description:
    "Saves a new version of a persona with every field given; saved versions never change and campaigns keep the version they target. Pass the version you read: a newer one answers a conflict. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    personaId,
    version: z.number().int().positive().describe("The version you read."),
    persona: personaInputSchema,
  }),
  run: async ({ personaId: id, version, persona }, api) =>
    linked(
      await api.send("PUT", `/v1/personas/${id}`, { ...persona, version }),
      api.appUrl(APP_PATHS.persona(id)),
    ),
});

export const listPersonaTemplatesTool = defineOutreachTool({
  name: "list_persona_templates",
  title: "List persona templates",
  description: "Lists the template library's personas every workspace may start from.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, industry, goal }),
  run: ({ industry: only, goal: forGoal }, api) =>
    api.get("/v1/template-library/personas", { industry: only, goal: forGoal }),
});

export const startPersonaFromTemplateTool = defineOutreachTool({
  name: "start_persona_from_template",
  title: "Start a persona from a template",
  description:
    "Copies a persona template into the workspace as your own personal persona, optionally renamed and tied to an offer. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    templateId,
    ...startPersonaSchema.shape,
  }),
  run: async ({ templateId: id, name, offerId }, api) => {
    const answer = await api.send("POST", `/v1/template-library/personas/${id}/start`, {
      name,
      offerId,
    });
    return linked(answer, api.appUrl(APP_PATHS.persona(idOf(answer))));
  },
});
