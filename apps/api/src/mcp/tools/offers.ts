/**
 * Offers (T-089, CR-112): what the workspace sells, read and written through
 * `/v1/offers` as the person. Saving an offer changes what reply drafts may
 * claim; it sends nothing. Drafting one from a product page reads the page
 * and runs a model (hosted mode charges credits) and saves nothing.
 */
import { z } from "zod";
import { offerInputSchema } from "../../features/offers/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

const OFFER_ID = /^ofr_[0-9A-HJKMNP-TV-Z]{26}$/;
const offerId = z.string().regex(OFFER_ID).describe("The offer's id, from list_offers.");
const before = z.string().optional().describe("The `next` of the previous page.");

/** The id an answer names, for its link. */
export function idOf(answer: Record<string, unknown>): string {
  return typeof answer["id"] === "string" ? answer["id"] : "";
}

export const listOffersTool = defineOutreachTool({
  name: "list_offers",
  title: "List offers",
  description: "Lists the workspace's offers (what it sells), newest first, a page at a time.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, before }),
  run: ({ before: page }, api) => api.get("/v1/offers", { before: page }),
});

export const getOfferTool = defineOutreachTool({
  name: "get_offer",
  title: "Read an offer",
  description:
    "Reads an offer at its current (or a named) version: one-liner, value props, proof points, pricing policy and the approved answers reply drafts may cite.",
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
    "Creates an offer (its version 1), shared with the workspace. Every field is required; use draft_offer_from_url for a first draft. Sends no email.",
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
    "Saves a new version of an offer with every field given; earlier versions stay readable and campaigns keep the version they target. Pass the version you read: a newer one answers a conflict. Sends no email.",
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

export const draftOfferFromUrlTool = defineOutreachTool({
  name: "draft_offer_from_url",
  title: "Draft an offer from a product page",
  description:
    "Reads the product page at a public https address and has a model draft an offer from it. Costs model credits in hosted mode. Saves nothing: check the draft, then create_offer. Sends no email.",
  access: "write",
  openWorld: true,
  input: z.object({
    workspaceId: workspaceField,
    productUrl: z
      .string()
      .trim()
      .min(1)
      .describe("The product's page, such as https://example.com."),
  }),
  run: async ({ productUrl }, api) =>
    linked(
      await api.send("POST", "/v1/offers/draft", { productUrl }),
      api.appUrl(`${APP_PATHS.offers}/new`),
    ),
});
