/**
 * The angle layer of reply drafts (layer 4 of docs/REFERENCE.md, Drafting
 * context; CR-054, T-051 step 4): the use case and the pain hypothesis of
 * the contact's newest angle that passed every check, so a reply to them
 * stays on the angle their first email was written on. A contact without
 * one (or a thread without a known contact) leaves the layer empty.
 * Defined with `draftingSources.define("angle", "angles", angleSource)`
 * from the handler registry, which loads wherever drafts are written.
 */
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { latestReadyAngle } from "./store.ts";

type AngleAnswer = SourceAnswers["angle"];

export async function angleSource(request: SourceRequest): Promise<AngleAnswer | null> {
  if (request.contactId === null) return null;
  const angle = await latestReadyAngle(request.repository, request.contactId);
  if (angle === null || angle.useCase === null || angle.pain === null) return null;
  return { useCase: angle.useCase, pain: angle.pain };
}
