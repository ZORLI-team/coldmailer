/** How offers and approved answers are answered (F-033). */
import { OFFERS_PAGE_SIZE } from "@ce/core/constants";
import type { z } from "@hono/zod-openapi";
import type { AnswerRow, OfferRow } from "../store.ts";
import type { OfferDefinition } from "../versions.ts";
import type { answerSchema, offerSchema, offerSummarySchema } from "./schemas.ts";

export function answerView(row: AnswerRow): z.infer<typeof answerSchema> {
  return {
    number: row.number,
    question: row.question,
    answer: row.answer,
    draftId: row.draftId,
    savedBy: row.savedBy,
    savedAt: row.createdAt,
  };
}

export function offerView(
  { offer, content, answers }: OfferDefinition,
  usedForDrafts: boolean,
): z.infer<typeof offerSchema> {
  return {
    id: offer.id,
    version: offer.version,
    contentVersion: content.version,
    name: content.name,
    oneLiner: content.oneLiner,
    productUrl: content.productUrl,
    valueProps: content.valueProps,
    proofPoints: content.proofPoints,
    pricing: { text: content.pricingText, published: content.pricingPublished },
    savedBy: content.savedBy,
    savedAt: content.createdAt,
    answers: answers.map(answerView),
    usedForDrafts,
    createdAt: offer.createdAt,
    ...(offer.archivedAt === null ? {} : { archivedAt: offer.archivedAt }),
  };
}

export function offerSummary(
  row: OfferRow,
  usedForDrafts: boolean,
): z.infer<typeof offerSummarySchema> {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    usedForDrafts,
    updatedAt: row.updatedAt,
    ...(row.archivedAt === null ? {} : { archivedAt: row.archivedAt }),
  };
}

/** The cursor of the next page: the last id of a full page, else null. */
export function nextOf(rows: readonly OfferRow[]): string | null {
  return rows.length === OFFERS_PAGE_SIZE ? (rows.at(-1)?.id ?? null) : null;
}
