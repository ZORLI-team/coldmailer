/**
 * Approved answers (AC-F033-3): save a question and its approved answer to
 * an offer (from the inbox composer, naming the reply draft, or from the
 * offer editor) and remove one. Both need `offers.update`; the answers are
 * read with their offer.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { addAnswer, removeAnswer } from "../answers.ts";
import { OFFERS_UPDATE, offersOf } from "./context.ts";
import {
  answerInputSchema,
  answerParamsSchema,
  answerSchema,
  offerParamsSchema,
} from "./schemas.ts";
import { answerView } from "./views.ts";

const TAGS = ["offers"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const forbidden = errorResponse(`Missing \`${OFFERS_UPDATE}\`.`);

export const addAnswerRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{id}/answers",
    operationId: "addApprovedAnswer",
    tags: TAGS,
    summary: "Save an approved answer to an offer; reply drafts may cite it from now on",
    request: {
      params: offerParamsSchema,
      body: { required: true, content: { "application/json": { schema: answerInputSchema } } },
    },
    responses: {
      201: json("The approved answer.", answerSchema),
      400: errorResponse("The question or answer is missing or too long."),
      401: signedOut,
      403: forbidden,
      404: errorResponse("No such offer, or no such reply draft, in this workspace."),
      409: errorResponse(
        "The offer keeps as many answers as it may, or another answer was saved at the same moment.",
      ),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const { id } = c.req.valid("param");
    const row = await addAnswer(
      context.db,
      context.workspaceId,
      id,
      c.req.valid("json"),
      context.userId,
    );
    return c.json(answerView(row), 201);
  },
});

export const removeAnswerRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "delete",
    path: "/{id}/answers/{number}",
    operationId: "removeApprovedAnswer",
    tags: TAGS,
    summary: "Remove an approved answer; reply drafts stop using it",
    request: { params: answerParamsSchema },
    responses: {
      200: json("The removed answer.", answerSchema),
      401: signedOut,
      403: forbidden,
      404: errorResponse("No such approved answer on this offer."),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const { id, number } = c.req.valid("param");
    const row = await removeAnswer(context.db, context.workspaceId, id, number, {
      actor: context.userId,
      at: context.runtime.now(),
    });
    return c.json(answerView(row), 200);
  },
});
