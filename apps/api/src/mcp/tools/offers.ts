/**
 * Offers (T-089, CR-112): what the workspace sells, read and written through
 * `/v1/offers` as the person. Saving an offer changes what reply drafts may
 * claim; it sends nothing.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { OFFER_FIELDS, offerInputSchema } from "../../features/offers/http/schemas.ts";
import { archivedField, defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";
import { pageFields, pageQuery } from "./page.ts";

const OFFER_ID = idPattern("ofr");
const offerId = z.string().regex(OFFER_ID).describe("The offer's id, from list_offers.");

/** The id an answer names, for its link. */
export function idOf(answer: Record<string, unknown>): string {
  return typeof answer["id"] === "string" ? answer["id"] : "";
}

export const listOffersTool = defineOutreachTool({
  name: "list_offers",
  title: "List offers",
  description:
    "Lists the workspace's offers (what it sells, or offers partners and authors), newest first, a page at a time.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    ...pageFields(OFFER_FIELDS),
    archived: archivedField,
  }),
  run: ({ archived, ...page }, api) => api.get("/v1/offers", { archived, ...pageQuery(page) }),
});

export const getOfferTool = defineOutreachTool({
  name: "get_offer",
  title: "Read an offer",
  description:
    "Reads an offer at its current (or a named) version: one-liner, value props, proof points, pricing policy, what it wants from people (`goal`, `ask`, `inReturn`), what is not offered, and the approved answers reply drafts may cite.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    offerId,
    version: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("A version; the current one by default."),
  }),
  run: async ({ offerId: id, version }, api) =>
    linked(await api.get(`/v1/offers/${id}`, { version }), api.appUrl(APP_PATHS.offer(id))),
});

export const createOfferTool = defineOutreachTool({
  name: "create_offer",
  title: "Create an offer",
  description:
    "Creates an offer (its version 1), shared with the workspace. Write every field yourself: read the product's page and state only what it says, since replies may claim exactly this. For something other than a sale (a partnership, a mention, a collaboration, affiliates), set `goal` and `ask`; ask the person what they give in return and what they do not offer, never guess it. Show it to the person before you save it. Sends no email.",
  access: "write",
  input: z.object({ workspaceId: workspaceField, offer: offerInputSchema }),
  run: async ({ offer }, api) => {
    const answer = await api.send("POST", "/v1/offers", offer);
    return linked(answer, api.appUrl(APP_PATHS.offer(idOf(answer))));
  },
});

export const updateOfferTool = defineOutreachTool({
  name: "update_offer",
  title: "Save a new version of an offer",
  description:
    "Saves a new version of an offer with every field given (`goal`, `ask`, `inReturn` and `notOffered` keep their value when left out); earlier versions stay readable and campaigns keep the version they target. Pass the version you read: a newer one answers a conflict. Sends no email.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    offerId,
    version: z.number().int().positive().describe("The version you read."),
    offer: offerInputSchema,
  }),
  run: async ({ offerId: id, version, offer }, api) =>
    linked(
      await api.send("PUT", `/v1/offers/${id}`, { ...offer, version }),
      api.appUrl(APP_PATHS.offer(id)),
    ),
});
