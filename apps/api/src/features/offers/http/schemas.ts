/** Request and answer schemas of `/v1/offers` (F-033). */
import { offers } from "@ce/db";
import { z } from "@hono/zod-openapi";
import {
  OFFER_LIST_ITEMS_MAX,
  OFFER_TEXT_MAX_CHARACTERS,
  NAME_MAX_CHARACTERS,
  PRODUCT_PAGE_URL_MAX_CHARACTERS,
} from "@ce/core/constants";
import { keySchema } from "../../goals/http/schemas.ts";
import { idPattern } from "@ce/core/ids";
import { isReadableAddress } from "../page/address.ts";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { OFFERS } from "../store.ts";

const OFFER_ID = idPattern("ofr");
const DRAFT_ID = idPattern("drf");

function readable(value: string): boolean {
  try {
    return isReadableAddress(new URL(value));
  } catch {
    return false;
  }
}

export const offerParamsSchema = z.object({ id: z.string().regex(OFFER_ID) });
export const answerParamsSchema = z.object({
  id: z.string().regex(OFFER_ID),
  number: z.coerce.number().int().positive(),
});
export const versionQuerySchema = z.object({
  version: z.coerce.number().int().positive().optional().openapi({
    description: "A version to read; the current one by default.",
  }),
});

const text = z.string().trim().min(1).max(OFFER_TEXT_MAX_CHARACTERS);
const address = z
  .string()
  .trim()
  .max(PRODUCT_PAGE_URL_MAX_CHARACTERS)
  .refine(readable, "a public https address with a domain name, such as https://example.com");
const items = z.array(text).max(OFFER_LIST_ITEMS_MAX);

const goal = keySchema.openapi({
  description:
    "What the offer wants from people: the key of a goal. Ready-made ones are `sell` (the default), `partner` (a partnership), `mention` (a mention or link in what they publish), `collaborate` (make something together) and `affiliate` (recommend us for a commission); `GET /v1/goals` lists them with the workspace's own, and `PUT /v1/goals/{goal}` makes one for anything else. Research, first emails and replies follow it. Left out of a new version, this and the next three keep what the previous version says.",
});

export const offerInputSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(NAME_MAX_CHARACTERS).openapi({ example: "InvoiceBot" }),
    oneLiner: text.openapi({ description: "What the product does and for whom, in one sentence." }),
    productUrl: address.nullable().openapi({ description: "The product's own site." }),
    valueProps: items.openapi({ description: "What the product does for its buyers." }),
    proofPoints: items.openapi({ description: "Facts that back the value props." }),
    pricing: z
      .strictObject({
        text: text
          .nullable()
          .openapi({ description: "The pricing policy as replies may state it." }),
        published: z.boolean().openapi({ description: "Whether replies may name prices." }),
      })
      .refine((pricing) => !pricing.published || pricing.text !== null, {
        error: "published pricing needs its text",
        path: ["text"],
      }),
    goal: goal.optional(),
    ask: text.nullable().optional().openapi({
      description:
        "What we ask them to do, in one sentence, such as `Add us to your list of invoicing tools`.",
    }),
    inReturn: items.optional().openapi({
      description:
        "What they get for it, such as a commission or a shared launch. Emails may say exactly this.",
    }),
    notOffered: items.optional().openapi({
      description:
        "What we do not offer or agree to, each as a short statement, such as `We do not pay for links`. Replies may say so; no email offers it.",
    }),
  })
  .openapi("OfferInput");

export const offerVersionInputSchema = offerInputSchema
  .extend({
    version: z.number().int().positive().openapi({
      description: "The version you edited; a newer one answers 409 `offer.version_changed`.",
    }),
  })
  .openapi("OfferVersionInput");

export const answerInputSchema = z
  .strictObject({
    question: text.openapi({ example: "Does it work with QuickBooks Online?" }),
    answer: text,
    draftId: z.string().regex(DRAFT_ID).nullable().default(null).openapi({
      description: "The reply draft the answer was approved in, when saved from the inbox.",
    }),
  })
  .openapi("ApprovedAnswerInput");

const contentShape = {
  name: z.string(),
  oneLiner: z.string(),
  productUrl: z.string().nullable(),
  valueProps: z.array(z.string()),
  proofPoints: z.array(z.string()),
  pricing: z.object({ text: z.string().nullable(), published: z.boolean() }),
  goal,
  ask: z.string().nullable(),
  inReturn: z.array(z.string()),
  notOffered: z.array(z.string()),
};

export const answerSchema = z
  .object({
    number: z.number().int().positive(),
    question: z.string(),
    answer: z.string(),
    draftId: z.string().nullable(),
    savedBy: z.string(),
    savedAt: z.number().int(),
  })
  .openapi("ApprovedAnswer");

export const offerSchema = z
  .object({
    id: z.string(),
    version: z.number().int().positive().openapi({ description: "The current version." }),
    contentVersion: z.number().int().positive().openapi({
      description: "The version this content belongs to.",
    }),
    ...contentShape,
    savedBy: z.string().openapi({ description: "Who saved this version." }),
    savedAt: z.number().int(),
    answers: z.array(answerSchema).openapi({ description: "Approved answers, oldest first." }),
    usedForDrafts: z.boolean().openapi({
      description:
        "Whether reply drafts use this offer: a running or paused campaign sells it, or it is the workspace's oldest, used for replies outside campaigns.",
    }),
    createdAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("Offer");

export const offerSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    version: z.number().int().positive(),
    usedForDrafts: z.boolean(),
    updatedAt: z.number().int(),
    archivedAt: z
      .number()
      .int()
      .optional()
      .openapi({ description: "When it was archived; absent while it is not." }),
  })
  .openapi("OfferSummary");

export const offerPageSchema = listAnswer("OfferPage", offerSummarySchema, z.string(), {
  countable: true,
});

export const OFFER_FIELDS = itemFields(offerSummarySchema, {
  table: offers,
  columns: { usedForDrafts: [] },
});
export const offersQuerySchema = z.object(listQuery(OFFERS, OFFER_FIELDS));
