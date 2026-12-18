/**
 * The persona agent (AC-F034-3): read the conversation about a persona (or
 * a new one), send the agent a message with the persona as the editor
 * holds it, and start over. The agent answers with its reply, the pages it
 * read and its draft; nothing is saved until the person saves the draft.
 * Each person has their own conversation with the agent.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { OFFER_ERRORS, offerDefinition } from "../../../features/offers/index.ts";
import { PERSONA_ERRORS } from "../../../features/personas/index.ts";
import { recordConversation } from "../../../features/data-rights/conversations.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { OfferBrief } from "../model.ts";
import {
  agentOf,
  conversationOf,
  conversationView,
  PERSONAS_UPDATE,
  RESOURCES_READ,
} from "./context.ts";
import { agentMessageSchema, agentParamsSchema, conversationSchema } from "./schemas.ts";
import { startingDraft } from "./starting-draft.ts";

const TAGS = ["personas"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const notFound = errorResponse("No such persona that you may see.");

/** The offer the draft names, as the agent is told it; 422 when it is not the workspace's. */
async function briefOf(
  db: Database,
  workspaceId: Id<"ws">,
  offerId: string | null,
): Promise<OfferBrief | null> {
  if (offerId === null) return null;
  try {
    const { content } = await offerDefinition(db, workspaceId, offerId);
    return {
      name: content.name,
      oneLiner: content.oneLiner,
      productUrl: content.productUrl,
      valueProps: [...content.valueProps],
    };
  } catch (error) {
    if (isAppError(error) && error.code === OFFER_ERRORS.notFound.code)
      throw new AppError(PERSONA_ERRORS.offerNotFound, { details: { offerId }, cause: error });
    throw error;
  }
}

export const getAgentRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/agent",
    operationId: "getPersonaAgent",
    tags: TAGS,
    summary: "Your conversation with the persona agent about a persona, and its draft",
    request: { params: agentParamsSchema },
    responses: {
      200: json("The conversation, oldest message first.", conversationSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { agent } = await agentOf(c, c.req.valid("param").id);
    return c.json(conversationView(await agent.conversation()), 200);
  },
});

export const sendAgentMessageRoute = defineRoute({
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/agent/messages",
    operationId: "sendPersonaAgentMessage",
    tags: TAGS,
    summary: "Tell the persona agent something; it may read pages and changes the draft",
    request: {
      params: agentParamsSchema,
      body: { required: true, content: { "application/json": { schema: agentMessageSchema } } },
    },
    responses: {
      200: json("The conversation with the agent's answer and its draft.", conversationSchema),
      400: errorResponse("The message is empty or too long, or the draft is not a persona."),
      401: signedOut,
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      404: notFound,
      402: errorResponse(
        "Hosted mode: the workspace has no credits left for the agent (`billing.insufficient_credits`).",
      ),
      409: errorResponse("The agent is still answering your last message (`persona_agent.busy`)."),
      422: errorResponse(
        "The draft's offer is not in this workspace (`persona.offer_not_found`), or the agent could not answer with a usable draft (`persona_agent.reply_failed`).",
      ),
      503: errorResponse("The model did not answer just now; try again."),
    },
  }),
  handler: async (c) => {
    const key = c.req.valid("param").id;
    const { member, db, agent, saved, correlationId } = await agentOf(c, key);
    const { text, draft: given } = c.req.valid("json");
    const draft = given ?? startingDraft(await agent.conversation(), saved);
    // Recorded so data rights can find and empty the conversation (CR-069, T-065).
    await recordConversation(db, member, key);
    const offer = await briefOf(db, member.workspaceId, draft.offerId);
    const result = await agent.send({ ...member, correlationId, text, draft, offer });
    return c.json(conversationView(conversationOf(result)), 200);
  },
});

export const resetAgentRoute = defineRoute({
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/agent",
    operationId: "resetPersonaAgent",
    tags: TAGS,
    summary: "Start the conversation with the persona agent over; saved versions stay",
    request: { params: agentParamsSchema },
    responses: {
      200: json("The empty conversation.", conversationSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { agent } = await agentOf(c, c.req.valid("param").id);
    return c.json(conversationView(await agent.reset()), 200);
  },
});
