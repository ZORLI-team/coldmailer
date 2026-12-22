/**
 * A first persona drafted from an offer's words (CR-151), for the person to
 * check and save. It needs `offers.update`; nothing is saved.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { createModelRunner } from "../../models/index.ts";
import { modelsOf } from "../../models/http/context.ts";
import { draftPersona } from "../draft.ts";
import { PERSONAS_UPDATE, personasOf } from "./context.ts";
import { personaDraftInputSchema, personaDraftSchema } from "./schemas.ts";

export const draftPersonaRoute = defineRoute({
  permission: PERSONAS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/draft",
    operationId: "draftPersona",
    tags: ["personas"],
    summary: "Have the agent draft a first persona from what an offer says; nothing is saved",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: personaDraftInputSchema } },
      },
    },
    responses: {
      200: {
        description: "The drafted persona, tied to no offer, for a person to check and save.",
        content: { "application/json": { schema: personaDraftSchema } },
      },
      400: errorResponse("The offer has no name or no one-line description."),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${PERSONAS_UPDATE}\`.`),
      422: errorResponse("No model could draft from this offer (`persona.draft_failed`)."),
      503: errorResponse("The model did not answer just now; try again."),
    },
  }),
  handler: async (c) => {
    const { member } = await personasOf(c);
    const drafted = await draftPersona(
      {
        runner: createModelRunner(modelsOf(c)),
        workspaceId: member.workspaceId,
        actor: member.userId,
        correlationId: c.get("correlationId"),
      },
      c.req.valid("json").offer,
    );
    return c.json({ persona: personaDraftSchema.shape.persona.parse(drafted) }, 200);
  },
});
