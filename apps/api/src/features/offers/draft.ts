/**
 * The offer agent (AC-F033-2): it reads the product page at an address
 * (`page/read.ts`) and asks a model, through the model runner (task
 * `research`, CL-AI-01), for an offer drafted from it. The answer is
 * validated (asked again once, then failed: CL-AI-03), cleaned and handed
 * back; nothing is saved until a person saves it as a version.
 */
import { OFFER_LIST_ITEMS_MAX, OFFER_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { AppError, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { z } from "zod";
import type { ModelRunner } from "../models/index.ts";
import { OFFER_ERRORS } from "./errors.ts";
import type { PageFetch } from "./network.ts";
import { readProductPage, type ProductPage } from "./page/read.ts";
import {
  OFFER_DRAFT_PROMPT_VERSION,
  OFFER_DRAFT_SYSTEM,
  offerDraftUserMessage,
} from "./prompts/offer-draft-v1.ts";
import type { OfferContent } from "./versions.ts";

const text = z.string().trim().max(OFFER_TEXT_MAX_CHARACTERS);
const items = z.array(text).max(OFFER_LIST_ITEMS_MAX);

export const offerDraftSchema = z.object({
  name: text.min(1),
  one_liner: text.min(1),
  value_props: items,
  proof_points: items,
  pricing_text: text.nullable(),
  pricing_published: z.boolean(),
});
export type OfferDraftAnswer = z.output<typeof offerDraftSchema>;

export interface OfferDraftContext {
  readonly runner: ModelRunner;
  readonly fetchPage: PageFetch;
  readonly workspaceId: Id<"ws">;
  readonly actor: string;
  readonly correlationId: string;
}

export interface OfferDraft {
  readonly content: OfferContent;
  readonly page: { readonly url: string; readonly title: string | null };
  readonly model: string;
  readonly provider: string;
}

const kept = (values: readonly string[]) => values.filter((value) => value !== "");

/** The model's answer as offer content; the page's address (after redirects) is the product's. */
export function contentOf(answer: OfferDraftAnswer, productUrl: string): OfferContent {
  const pricing =
    answer.pricing_text === null || answer.pricing_text === "" ? null : answer.pricing_text;
  return {
    name: answer.name,
    oneLiner: answer.one_liner,
    productUrl,
    valueProps: kept(answer.value_props),
    proofPoints: kept(answer.proof_points),
    pricing: { text: pricing, published: pricing !== null && answer.pricing_published },
  };
}

async function ask(context: OfferDraftContext, page: ProductPage) {
  try {
    return await context.runner.structured(
      {
        workspaceId: context.workspaceId,
        task: "research",
        promptVersion: OFFER_DRAFT_PROMPT_VERSION,
        scope: { memberId: context.actor },
        actor: context.actor,
        correlationId: context.correlationId,
      },
      {
        messages: [
          { role: "system", content: OFFER_DRAFT_SYSTEM },
          { role: "user", content: offerDraftUserMessage(page) },
        ],
        schemaName: "offer_draft",
        schema: offerDraftSchema,
      },
    );
  } catch (error) {
    if (isAppError(error) && error.kind === "permanent")
      throw new AppError(OFFER_ERRORS.draftFailed, {
        details: { reason: error.code },
        cause: error,
      });
    throw error;
  }
}

/** An offer drafted from the page at `address`; not saved. */
export async function draftOffer(context: OfferDraftContext, address: string): Promise<OfferDraft> {
  const page = await readProductPage(context.fetchPage, address);
  const answer = await ask(context, page);
  return {
    content: contentOf(answer.value, page.url),
    page: { url: page.url, title: page.title },
    model: answer.model,
    provider: answer.provider,
  };
}
