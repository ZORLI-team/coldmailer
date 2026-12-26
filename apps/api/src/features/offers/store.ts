/**
 * Reading offers through a workspace's scoped repository (F-033), so every
 * query names the workspace; the list is paged by id (ULIDs sort by time), newest
 * first, OFFERS_PAGE_SIZE a page.
 */
import { z } from "@hono/zod-openapi";
import { idPattern } from "@ce/core/ids";
import { OFFER_ANSWERS_MAX, OFFERS_PAGE_SIZE } from "@ce/core/constants";
import {
  and,
  approvedAnswers,
  asc,
  campaigns,
  eq,
  inArray,
  isNull,
  offers,
  offerVersions,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { afterValue, byCreation, defineList } from "../../http/lists/index.ts";
import { archivedFilter } from "../archiving/query.ts";

export type OfferRow = Row<typeof offers>;
export type OfferVersionRow = Row<typeof offerVersions>;
export type AnswerRow = Row<typeof approvedAnswers>;

export async function findOffer(
  repository: ScopedRepository,
  offerId: string,
): Promise<OfferRow | null> {
  const [row] = await repository.select(offers, {
    where: eq(offers.id, offerId),
    limit: 1,
  });
  return row ?? null;
}

/** The workspace's first offer that is not archived: the one reply drafts use until campaigns name theirs (T-053). */
export async function firstOffer(repository: ScopedRepository): Promise<OfferRow | null> {
  const [row] = await repository.select(offers, {
    where: isNull(offers.archivedAt),
    orderBy: [asc(offers.id)],
    limit: 1,
  });
  return row ?? null;
}

/** The offers that running and paused campaigns sell; replies to their emails use them. */
export async function soldOffers(repository: ScopedRepository): Promise<ReadonlySet<string>> {
  const rows = await repository.select(campaigns, {
    where: inArray(campaigns.status, ["active", "paused"]),
  });
  return new Set(rows.flatMap(({ offerId }) => offerId ?? []));
}

export async function versionOf(
  repository: ScopedRepository,
  offerId: string,
  version: number,
): Promise<OfferVersionRow | null> {
  const [row] = await repository.select(offerVersions, {
    where: and(eq(offerVersions.offerId, offerId), eq(offerVersions.version, version)),
    limit: 1,
  });
  return row ?? null;
}

/** The offer's approved answers that were not removed, oldest first. */
export async function activeAnswers(
  repository: ScopedRepository,
  offerId: string,
): Promise<AnswerRow[]> {
  return await repository.select(approvedAnswers, {
    where: and(eq(approvedAnswers.offerId, offerId), isNull(approvedAnswers.removedAt)),
    orderBy: [asc(approvedAnswers.number)],
    limit: OFFER_ANSWERS_MAX,
  });
}

/** The workspace's offers, newest first. */
export const OFFERS = defineList({
  sorts: byCreation(offers.id),
  defaultSort: "-createdAt",
  filters: { archived: archivedFilter(offers.archivedAt) },
  countable: true,
  pageSize: OFFERS_PAGE_SIZE,
  legacy: afterValue("before", z.string().regex(idPattern("ofr"))),
});
