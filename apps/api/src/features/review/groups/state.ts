/**
 * Where each email of a group stands (CR-185), read from the emails and
 * their decisions as they are now, so nothing here can fall behind them.
 * The sample is the first `sampleSize` emails, in the group's random order,
 * that are still in the group.
 */
import { angleReviews, asc, emailGroupItems, eq, inJsonList, type ScopedRepository } from "@ce/db";
import type { ReviewRow } from "../store.ts";
import { stillApprovable, type GroupItemRow, type GroupRow } from "./store.ts";

/**
 * `waiting` for a decision; `approved` after being read; `approved_together`
 * with the group; `rejected`; or `left` the group, because it changed, was
 * decided elsewhere, or cannot be approved.
 */
export type EmailState = "waiting" | "approved" | "approved_together" | "rejected" | "left";

export interface GroupEmail {
  readonly item: GroupItemRow;
  readonly state: EmailState;
  readonly review: ReviewRow | null;
  /** Why it left: an error code, or `changed`. */
  readonly why: string | null;
  readonly inSample: boolean;
}

const keyOf = (row: { contactId: string; runId: string }) => `${row.contactId}:${row.runId}`;

function stateOf(
  group: GroupRow,
  item: GroupItemRow,
  review: ReviewRow | undefined,
  writtenAt: number | undefined,
): Pick<GroupEmail, "state" | "why"> {
  if (review !== undefined) {
    if (review.decision === "rejected") return { state: "rejected", why: null };
    if (review.groupId === null) return { state: "approved", why: null };
    return review.groupId === group.id
      ? { state: "approved_together", why: null }
      : { state: "left", why: "changed" };
  }
  if (item.leftReason !== null) return { state: "left", why: item.leftReason };
  return writtenAt === item.writtenAt
    ? { state: "waiting", why: null }
    : { state: "left", why: "changed" };
}

export async function emailsOf(
  workspace: ScopedRepository,
  group: GroupRow,
): Promise<GroupEmail[]> {
  const items = await workspace.select(emailGroupItems, {
    where: eq(emailGroupItems.groupId, group.id),
    orderBy: [asc(emailGroupItems.position)],
  });
  const contactIds = items.map(({ contactId }) => contactId);
  const [waiting, reviews] = await Promise.all([
    stillApprovable(workspace, contactIds),
    workspace.select(angleReviews, { where: inJsonList(angleReviews.contactId, contactIds) }),
  ]);
  const decided = new Map(reviews.map((review) => [keyOf(review), review]));
  let sampled = 0;
  return items.map((item) => {
    const review = decided.get(keyOf(item));
    const at = stateOf(group, item, review, waiting.get(keyOf(item)));
    const inSample = at.state !== "left" && sampled < group.sampleSize;
    if (inSample) sampled += 1;
    return { item, ...at, review: review ?? null, inSample };
  });
}

/** What the group still asks of the person who reads it. */
export function readingOf(emails: readonly GroupEmail[]) {
  const sample = emails.filter(({ inSample }) => inSample);
  return {
    toRead: sample.filter(({ state }) => state === "waiting"),
    /** The emails that would be approved without being read. */
    rest: emails.filter(({ inSample, state }) => !inSample && state === "waiting"),
    edited: sample.filter(({ state, review }) => state === "approved" && review?.edited === true),
  };
}
