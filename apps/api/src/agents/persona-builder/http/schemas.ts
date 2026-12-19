/** Request and answer schemas of the persona agent's routes (F-034, AC-F034-3). */
import { z } from "@hono/zod-openapi";
import { PERSONA_AGENT_MESSAGE_MAX_CHARACTERS } from "@ce/core/constants";
import { SENIORITY_LEVELS } from "../../../features/personas/index.ts";
import { builderDraftSchema, DRAFT_PARTS } from "../model.ts";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";

export const agentParamsSchema = z.object({
  id: z
    .string()
    .regex(new RegExp(`^(new|prs_${ULID})$`))
    .openapi({ description: "The persona's id, or `new` for a persona not saved yet." }),
});

export const agentMessageSchema = z
  .strictObject({
    text: z.string().trim().min(1).max(PERSONA_AGENT_MESSAGE_MAX_CHARACTERS).openapi({
      example: "We want agencies that bill clients every month. Skip anyone under 10 people.",
    }),
    draft: builderDraftSchema.optional().openapi({
      description:
        "The persona as the editor holds it now, saved or not (its name may still be blank); the agent works on it. Left out, the agent works on the draft it last wrote, else the persona's current version, else an empty persona.",
    }),
  })
  .openapi("PersonaAgentMessage");

const listShape = z.object({ values: z.array(z.string()), why: z.string().nullable() });

const draftSchema = z
  .object({
    name: z.string(),
    offerId: z.string().nullable(),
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
  })
  .openapi("PersonaAgentDraft", {
    description: "The persona draft as the agent left it; a person saves it as a version.",
  });

const messageSchema = z
  .object({
    number: z.number().int().positive(),
    from: z.enum(["person", "agent"]),
    text: z.string(),
    at: z.number().int(),
    pages: z
      .array(z.object({ url: z.string(), title: z.string().nullable() }))
      .openapi({ description: "The pages the agent read for this answer." }),
    changed: z
      .array(z.enum(DRAFT_PARTS))
      .openapi({ description: "The parts of the draft this answer changed." }),
  })
  .openapi("PersonaAgentChatMessage");

export const conversationSchema = z
  .object({ messages: z.array(messageSchema), draft: draftSchema.nullable() })
  .openapi("PersonaAgentConversation");
