/**
 * Approved answers (AC-F033-3): a question and the answer a person approved
 * for it, attached to an offer, most often saved from the inbox composer
 * after a reply was sent (the draft it came from is kept). Each gets the
 * offer's next number, so its id in a reply draft's sources stays the same
 * (`<offer id>/answer/<number>`). Removing one keeps its row; reply drafts
 * read only the others. An offer keeps at most OFFER_ANSWERS_MAX.
 */
import { OFFER_ANSWERS_MAX } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  approvedAnswers,
  drafts,
  eq,
  isNull,
  offers,
  type Database,
  type ScopedRepository,
} from "@ce/db";
import { OFFER_ERRORS } from "./errors.ts";
import { activeAnswers, findOffer, type AnswerRow } from "./store.ts";

export interface AnswerInput {
  readonly question: string;
  readonly answer: string;
  /** The reply draft it comes from, when saved from the inbox. */
  readonly draftId: string | null;
}

async function assertDraft(repository: ScopedRepository, draftId: string): Promise<void> {
  const [row] = await repository.select(drafts, {
    where: eq(drafts.id, draftId),
    limit: 1,
  });
  if (row === undefined) throw new AppError(OFFER_ERRORS.draftNotFound);
}

export async function addAnswer(
  db: Database,
  workspaceId: Id<"ws">,
  offerId: string,
  input: AnswerInput,
  actor: string,
): Promise<AnswerRow> {
  const workspace = db.forWorkspace(workspaceId);
  const offer = await findOffer(workspace, offerId);
  if (offer === null) throw new AppError(OFFER_ERRORS.notFound);
  if (input.draftId !== null) await assertDraft(workspace, input.draftId);
  if ((await activeAnswers(workspace, offerId)).length >= OFFER_ANSWERS_MAX)
    throw new AppError(OFFER_ERRORS.answersFull, { details: { max: OFFER_ANSWERS_MAX } });
  const number = offer.answersAdded + 1;
  try {
    const [inserted] = await db.batch([
      workspace.insert(approvedAnswers, {
        offerId,
        number,
        question: input.question,
        answer: input.answer,
        draftId: input.draftId,
        savedBy: actor,
        removedAt: null,
        removedBy: null,
      }),
      workspace.update(
        offers,
        { answersAdded: number },
        and(eq(offers.id, offerId), eq(offers.answersAdded, offer.answersAdded)),
      ),
    ]);
    const [row] = inserted;
    if (row === undefined) throw new AppError(OFFER_ERRORS.answersChanged);
    return row;
  } catch (error) {
    if (isAppError(error) && error.code === CORE_ERRORS.conflict.code)
      throw new AppError(OFFER_ERRORS.answersChanged, { cause: error });
    throw error;
  }
}

/** Removes an approved answer; reply drafts stop using it. Answers the removed row. */
export async function removeAnswer(
  db: Database,
  workspaceId: Id<"ws">,
  offerId: string,
  number: number,
  change: { readonly actor: string; readonly at: number },
): Promise<AnswerRow> {
  const [rows] = await db.batch([
    db
      .forWorkspace(workspaceId)
      .update(
        approvedAnswers,
        { removedAt: change.at, removedBy: change.actor },
        and(
          eq(approvedAnswers.offerId, offerId),
          eq(approvedAnswers.number, number),
          isNull(approvedAnswers.removedAt),
        ),
      ),
  ]);
  const [row] = rows;
  if (row === undefined) throw new AppError(OFFER_ERRORS.notFound);
  return row;
}
