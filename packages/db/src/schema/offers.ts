/**
 * Offers (F-033, built by T-043): what the workspace sells.
 *
 * - `offers`: one offer, shared within the workspace (its ownership row is
 *   `shared`). `version` is its current version; saving an edit writes the
 *   next `offer_versions` row and moves it, so earlier versions stay
 *   readable (AC-F033-1). `answers_added` numbers its approved answers.
 * - `offer_versions`: the content of one version: the name, the one-liner,
 *   the product's address, the value props and proof points, and the
 *   pricing policy (its text, and whether prices may be named in replies).
 *   Since CR-254 also what it is for: the goal, what we ask people to do,
 *   what they get in return and what we do not offer. All four are null in
 *   versions saved before it, which sell.
 * - `approved_answers`: answers a person approved for the offer, most saved
 *   from the inbox composer (AC-F033-3): the question, the answer, who saved
 *   it and the draft it came from. Removing one keeps the row
 *   (`removed_at`); reply drafts read only the others.
 */
import type { OfferGoal } from "@ce/core/offers";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const offers = sqliteTable(
  "offers",
  {
    ...scopeColumns(),
    /** An `ofr_` id. */
    id: text("id").primaryKey(),
    /** The current version's name, for lists. */
    name: text("name").notNull(),
    /** The current version. */
    version: integer("version").notNull(),
    /** How many approved answers were ever added: the next one gets this plus one. */
    answersAdded: integer("answers_added").notNull(),
    /** BuildBase user ids of who created it and who saved the current version. */
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull(),
    /** When a person archived it (CR-123, FLOW-9): hidden from lists; null while in use. */
    archivedAt: integer("archived_at"),
  },
  (table) => [index("offers_workspace_id").on(table.workspaceId, table.id)],
);

export const offerVersions = sqliteTable(
  "offer_versions",
  {
    ...scopeColumns(),
    offerId: text("offer_id").notNull(),
    version: integer("version").notNull(),
    name: text("name").notNull(),
    oneLiner: text("one_liner").notNull(),
    /** The product's own site (https), or null. */
    productUrl: text("product_url"),
    valueProps: text("value_props", { mode: "json" }).$type<string[]>().notNull(),
    proofPoints: text("proof_points", { mode: "json" }).$type<string[]>().notNull(),
    /** The pricing policy as replies may state it. */
    pricingText: text("pricing_text"),
    /** Whether replies may name prices (docs/REFERENCE.md: no price unless published). */
    pricingPublished: integer("pricing_published", { mode: "boolean" }).notNull(),
    /** What the offer wants from people (CR-254); null for versions saved before it, read as a sale. */
    goal: text("goal").$type<OfferGoal>(),
    /** What we ask them to do, or null. */
    ask: text("ask"),
    /** What they get in return, such as a commission; null is none. */
    inReturn: text("in_return", { mode: "json" }).$type<string[]>(),
    /** What we do not offer or agree to; null is none. */
    notOffered: text("not_offered", { mode: "json" }).$type<string[]>(),
    /** BuildBase user id of who saved this version. */
    savedBy: text("saved_by").notNull(),
  },
  (table) => [
    uniqueIndex("offer_versions_workspace_offer_version").on(
      table.workspaceId,
      table.offerId,
      table.version,
    ),
  ],
);

export const approvedAnswers = sqliteTable(
  "approved_answers",
  {
    ...scopeColumns(),
    offerId: text("offer_id").notNull(),
    /** 1 for the offer's first answer, then on; never reused. */
    number: integer("number").notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    /** The reply draft it was saved from, or null when written in the offer editor. */
    draftId: text("draft_id"),
    /** BuildBase user id of who saved it. */
    savedBy: text("saved_by").notNull(),
    removedAt: integer("removed_at"),
    removedBy: text("removed_by"),
  },
  (table) => [
    uniqueIndex("approved_answers_workspace_offer_number").on(
      table.workspaceId,
      table.offerId,
      table.number,
    ),
  ],
);
