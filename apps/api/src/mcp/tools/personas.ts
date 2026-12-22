/**
 * Personas (T-089, CR-112): who the workspace writes to, read and written
 * through `/v1/personas` as the person, the persona agent's conversation
 * (the builder the app's editor uses; each message runs a model and is
 * charged credits in hosted mode), and the template library's personas.
 * None sends email.
 */
import { PERSONA_AGENT_MESSAGE_MAX_CHARACTERS } from "@ce/core/constants";
import { z } from "zod";
import {
  personaDraftInputSchema,
  personaInputSchema,
} from "../../features/personas/http/schemas.ts";
import { startPersonaSchema } from "../../features/templates-library/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { idOf } from "./offers.ts";

const PERSONA_ID = /^prs_[0-9A-HJKMNP-TV-Z]{26}$/;
/** A template's BuildBase record id. */
export const templateId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .describe("The template's id, from the template list.");

const personaId = z.string().regex(PERSONA_ID).describe("The persona's id, from list_personas.");
const builderId = z
  .string()
  .regex(new RegExp(`^(new|${PERSONA_ID.source.slice(1, -1)})$`))
  .describe("The persona's id, or `new` for a persona not saved yet.");
const industry = z.string().trim().min(1).optional().describe("Only this industry's templates.");

export const listPersonasTool = defineOutreachTool({
  name: "list_personas",
  title: "List personas",
  description: "Lists the personas you may see (your own and the shared ones), a page at a time.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    after: z.string().optional().describe("The `next` of the previous page."),
  }),
  run: ({ after }, api) => api.get("/v1/personas", { after }),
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
    "Creates a persona (its version 1) from every field, personal unless shared. To start from a ready-made one use start_persona_from_template; to build one by talking use message_persona_builder with `new`. Sends no email.",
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

export const draftPersonaFromOfferTool = defineOutreachTool({
  name: "draft_persona_from_offer",
  title: "Draft a persona from an offer",
  description:
    "Has a model draft who to write to from what an offer says (its name, one-liner, value props and proof points, from get_offer or draft_offer_from_url). Costs model credits in hosted mode. Saves nothing: check the draft, set its offerId, then create_persona. Sends no email.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, offer: personaDraftInputSchema.shape.offer }),
  run: async ({ offer }, api) =>
    linked(
      await api.send("POST", "/v1/personas/draft", { offer }),
      api.appUrl(`${APP_PATHS.personas}/new`),
    ),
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

export const getPersonaBuilderTool = defineOutreachTool({
  name: "get_persona_builder",
  title: "Read the persona builder conversation",
  description:
    "Reads your conversation with the persona agent about a persona (or `new`), and the draft it holds. The draft is not saved until create_persona or update_persona.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, personaId: builderId }),
  run: ({ personaId: id }, api) => api.get(`/v1/personas/${id}/agent`),
});

export const messagePersonaBuilderTool = defineOutreachTool({
  name: "message_persona_builder",
  title: "Tell the persona builder something",
  description:
    "Tells the persona agent something about who to write to (it may read public pages) and answers its reply and the changed draft. Each message runs a model and costs credits in hosted mode. Saves nothing: save the draft with create_persona or update_persona. Sends no email.",
  access: "write",
  openWorld: true,
  input: z.object({
    workspaceId: workspaceField,
    personaId: builderId,
    text: z.string().trim().min(1).max(PERSONA_AGENT_MESSAGE_MAX_CHARACTERS),
  }),
  run: async ({ personaId: id, text }, api) => {
    // No draft: the agent works on the one it last wrote, the saved version, or an empty one.
    const answer = await api.send("POST", `/v1/personas/${id}/agent/messages`, { text });
    const path = id === "new" ? `${APP_PATHS.personas}/new` : APP_PATHS.persona(id);
    return linked(answer, api.appUrl(path));
  },
});

export const listPersonaTemplatesTool = defineOutreachTool({
  name: "list_persona_templates",
  title: "List persona templates",
  description: "Lists the template library's personas every workspace may start from.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, industry }),
  run: ({ industry: only }, api) => api.get("/v1/template-library/personas", { industry: only }),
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
