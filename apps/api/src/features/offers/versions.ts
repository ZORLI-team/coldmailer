/**
 * Creating offers and saving new versions (AC-F033-1): an offer is shared
 * within the workspace from the moment it is created (its ownership row is
 * `shared`, owned by who created it); an edit never changes a saved
 * version, it writes the next one and moves the offer to it. Two edits of
 * the same version race on the versions' unique index; the second is told
 * the version changed. What the offer is for (CR-254) may be left out: a new
 * offer then sells, and a new version keeps what the one before it says, so
 * an agent that does not know these fields never clears them.
 */
import { AppError, isConflict } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { goalOf } from "@ce/core/offers";
import { and, eq, offerVersions, offers, type Database } from "@ce/db";
import { claimResource } from "../../platform/ownership/index.ts";
import { assertUsable } from "../goals/index.ts";
import { OFFER_ERRORS } from "./errors.ts";
import {
  activeAnswers,
  findOffer,
  versionOf,
  type AnswerRow,
  type OfferRow,
  type OfferVersionRow,
} from "./store.ts";

/** What one version of an offer says. */
export interface OfferContent {
  readonly name: string;
  readonly oneLiner: string;
  readonly productUrl: string | null;
  readonly valueProps: readonly string[];
  readonly proofPoints: readonly string[];
  readonly pricing: { readonly text: string | null; readonly published: boolean };
  readonly goal?: string | undefined;
  readonly ask?: string | null | undefined;
  readonly inReturn?: readonly string[] | undefined;
  readonly notOffered?: readonly string[] | undefined;
}

type Aim = Pick<OfferVersionRow, "goal" | "ask" | "inReturn" | "notOffered">;

/** What the offer is for: each part given, else as the version before has it. */
const aimOf = (content: OfferContent, before: Aim | null) => ({
  goal: content.goal ?? goalOf(before?.goal),
  ask: content.ask === undefined ? (before?.ask ?? null) : content.ask,
  inReturn: [...(content.inReturn ?? before?.inReturn ?? [])],
  notOffered: [...(content.notOffered ?? before?.notOffered ?? [])],
});

export interface OfferDefinition {
  readonly offer: OfferRow;
  /** The version shown: the current one unless another was asked for. */
  readonly content: OfferVersionRow;
  readonly answers: readonly AnswerRow[];
}

export interface OfferWriter {
  readonly db: Database;
  readonly newId: (prefix: "ofr") => Id<"ofr">;
}

function versionRow(
  { offerId, version, before }: { offerId: string; version: number; before: Aim | null },
  content: OfferContent,
  actor: string,
) {
  return {
    offerId,
    version,
    name: content.name,
    oneLiner: content.oneLiner,
    productUrl: content.productUrl,
    valueProps: [...content.valueProps],
    proofPoints: [...content.proofPoints],
    pricingText: content.pricing.text,
    pricingPublished: content.pricing.published,
    ...aimOf(content, before),
    savedBy: actor,
  };
}

export async function createOffer(
  writer: OfferWriter,
  workspaceId: Id<"ws">,
  content: OfferContent,
  actor: string,
): Promise<OfferDefinition> {
  const { db } = writer;
  const id = writer.newId("ofr");
  const workspace = db.forWorkspace(workspaceId);
  if (content.goal !== undefined) await assertUsable(workspace, content.goal);
  await db.batch([
    workspace.insert(offers, {
      id,
      name: content.name,
      version: 1,
      answersAdded: 0,
      createdBy: actor,
      updatedBy: actor,
    }),
    workspace.insert(
      offerVersions,
      versionRow({ offerId: id, version: 1, before: null }, content, actor),
    ),
    claimResource(db, workspaceId, {
      resourceType: "offer",
      resourceId: id,
      ownerId: actor,
      scope: "shared",
    }),
  ]);
  return await offerDefinition(db, workspaceId, id);
}

/** Saves `content` as the version after `basedOn`, which must be the current one. */
export async function saveOfferVersion(
  db: Database,
  workspaceId: Id<"ws">,
  offerId: string,
  input: { readonly content: OfferContent; readonly basedOn: number },
  actor: string,
): Promise<OfferDefinition> {
  const workspace = db.forWorkspace(workspaceId);
  const current = await findOffer(workspace, offerId);
  if (current === null) throw new AppError(OFFER_ERRORS.notFound);
  if (current.version !== input.basedOn)
    throw new AppError(OFFER_ERRORS.versionChanged, { details: { version: current.version } });
  const before = await versionOf(workspace, offerId, current.version);
  const { goal } = input.content;
  // An archived goal stays with the offers that have it.
  if (goal !== undefined && goal !== goalOf(before?.goal)) await assertUsable(workspace, goal);
  const version = current.version + 1;
  try {
    await db.batch([
      workspace.insert(
        offerVersions,
        versionRow({ offerId, version, before }, input.content, actor),
      ),
      workspace.update(
        offers,
        { name: input.content.name, version, updatedBy: actor },
        and(eq(offers.id, offerId), eq(offers.version, input.basedOn)),
      ),
    ]);
  } catch (error) {
    if (isConflict(error)) throw new AppError(OFFER_ERRORS.versionChanged, { cause: error });
    throw error;
  }
  return await offerDefinition(db, workspaceId, offerId);
}

/** The offer with the content of `version` (its current one by default) and its approved answers. */
export async function offerDefinition(
  db: Database,
  workspaceId: Id<"ws">,
  offerId: string,
  version?: number,
): Promise<OfferDefinition> {
  const workspace = db.forWorkspace(workspaceId);
  const offer = await findOffer(workspace, offerId);
  if (offer === null) throw new AppError(OFFER_ERRORS.notFound);
  const [content, answers] = await Promise.all([
    versionOf(workspace, offerId, version ?? offer.version),
    activeAnswers(workspace, offerId),
  ]);
  if (content === null)
    throw new AppError(OFFER_ERRORS.notFound, { details: { version: version ?? null } });
  return { offer, content, answers };
}
