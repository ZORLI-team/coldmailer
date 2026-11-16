/**
 * The offer agent's route (AC-F033-2): an offer drafted from the product
 * page at an address, for the person to check in the editor and save. It
 * needs `offers.update`; nothing is saved.
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { createModelRunner } from "../../models/index.ts";
import { modelsOf } from "../../models/http/context.ts";
import { draftOffer } from "../draft.ts";
import { offerPageFetch } from "../network.ts";
import { OFFERS_UPDATE, offersOf } from "./context.ts";
import { draftInputSchema, offerDraftSchema } from "./schemas.ts";

export const draftOfferRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/draft",
    operationId: "draftOffer",
    tags: ["offers"],
    summary: "Have the agent draft an offer from the product page at an address; nothing is saved",
    request: {
      body: { required: true, content: { "application/json": { schema: draftInputSchema } } },
    },
    responses: {
      200: {
        description: "The drafted offer, for a person to check and save.",
        content: { "application/json": { schema: offerDraftSchema } },
      },
      400: errorResponse("The address is not a public https address (`offer.address_refused`)."),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${OFFERS_UPDATE}\`.`),
      422: errorResponse(
        "The page could not be read (`offer.page_unreachable`), or no model could draft from it (`offer.draft_failed`).",
      ),
      503: errorResponse("The model did not answer just now; try again."),
    },
  }),
  handler: async (c) => {
    const context = await offersOf(c);
    const drafted = await draftOffer(
      {
        runner: createModelRunner(modelsOf(c)),
        fetchPage: offerPageFetch,
        workspaceId: context.workspaceId,
        actor: context.userId,
        correlationId: context.correlationId,
      },
      c.req.valid("json").productUrl,
    );
    const { content, page } = drafted;
    const offer = {
      ...content,
      valueProps: [...content.valueProps],
      proofPoints: [...content.proofPoints],
      pricing: { ...content.pricing },
    };
    return c.json({ offer, page: { ...page } }, 200);
  },
});
