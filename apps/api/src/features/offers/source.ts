/**
 * The offer layer of reply drafts (layer 3 of docs/REFERENCE.md, Drafting
 * context; CR-054): the workspace's offer at its current version (its
 * one-liner, value props, proof points and pricing policy, and whether
 * prices may be named), its product address, and every approved answer,
 * so a draft can cite them (F labels) and the checker can match each
 * product claim. Each fact's id starts with the offer's id: the version's
 * facts are `<offer>/v<version>/<kind>/<n>`, answers `<offer>/answer/<n>`.
 * Until campaigns name the offer they sell (T-053), drafts use the
 * workspace's first offer. Defined with `draftingSources.define` from the
 * route registry.
 */
import { aimFor, goalOf, type OfferAim } from "@ce/core/offers";
import type { ScopedRepository } from "@ce/db";
import type { SourceAnswers, SourceRequest } from "../drafting/index.ts";
import { goalNamed } from "../goals/index.ts";
import {
  activeAnswers,
  firstOffer,
  versionOf,
  type AnswerRow,
  type OfferVersionRow,
} from "./store.ts";

type OfferAnswer = SourceAnswers["offer"];
type Fact = OfferAnswer["facts"][number];

/** The facts of one version and the answers, as the drafting context lists them. */
export function offerFacts(content: OfferVersionRow, answers: readonly AnswerRow[]): Fact[] {
  const base = `${content.offerId}/v${String(content.version)}`;
  const many = (kind: Fact["kind"], texts: readonly string[]): Fact[] =>
    texts.map((text, at) => ({ id: `${base}/${kind}/${String(at + 1)}`, kind, text }));
  return [
    { id: `${base}/one_liner`, kind: "one_liner", text: content.oneLiner },
    ...many("value_prop", content.valueProps),
    ...many("proof_point", content.proofPoints),
    ...many("in_return", content.inReturn ?? []),
    ...many("not_offered", content.notOffered ?? []),
    ...(content.pricingText === null
      ? []
      : [{ id: `${base}/pricing`, kind: "pricing" as const, text: content.pricingText }]),
    ...answers.map((answer) => ({
      id: `${content.offerId}/answer/${String(answer.number)}`,
      kind: "answer" as const,
      text: answer.answer,
      question: answer.question,
    })),
  ];
}

/** What the version is for (CR-254). */
export const offerAim = async (
  repository: ScopedRepository,
  content: OfferVersionRow,
): Promise<OfferAim> =>
  aimFor(await goalNamed(repository, goalOf(content.goal)), content.ask, content.notOffered ?? []);

/** The workspace's offer for a reply draft, or null when it has none. */
export async function offerLayer(repository: ScopedRepository): Promise<OfferAnswer | null> {
  const offer = await firstOffer(repository);
  if (offer === null) return null;
  const [content, answers] = await Promise.all([
    versionOf(repository, offer.id, offer.version),
    activeAnswers(repository, offer.id),
  ]);
  if (content === null) return null;
  return {
    name: content.name,
    productUrl: content.productUrl,
    pricingPublished: content.pricingPublished,
    aim: await offerAim(repository, content),
    facts: offerFacts(content, answers),
  };
}

/** The drafting source of the offer layer, through the request's scoped repository. */
export function offerSource(request: SourceRequest): Promise<OfferAnswer | null> {
  return offerLayer(request.repository);
}
