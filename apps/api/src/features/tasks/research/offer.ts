/**
 * Everything the workspace saved about the offer, for the agent that
 * researches a company (CR-254): it judges what is a reason to write only
 * as well as it knows what we offer, want and refuse. A price that is not
 * published stays out, as in the research skill.
 */
import { aimLines, answerLines, GOAL_WORDS, priceWords } from "@ce/core/offers";
import type { ScopedRepository } from "@ce/db";
import type { OfferForAngle } from "../../angles/index.ts";
import { offerAim } from "../../offers/index.ts";
import { activeAnswers, versionOf } from "../../offers/store.ts";

const NO_OFFER =
  "No offer is saved for this persona, so nothing here says what we offer. Do not guess it: research the company by what follows, and tell the user that the persona needs an offer.";

const listed = (heading: string, lines: readonly string[]) =>
  lines.length === 0 ? [] : [heading, ...lines.map((line) => `- ${line}`)];

export async function offered(
  repository: ScopedRepository,
  offer: Pick<OfferForAngle, "offerId" | "version"> | null,
): Promise<string> {
  if (offer === null) return NO_OFFER;
  const [content, answers] = await Promise.all([
    versionOf(repository, offer.offerId, offer.version),
    activeAnswers(repository, offer.offerId),
  ]);
  if (content === null) return NO_OFFER;
  const aim = offerAim(content);
  const price = priceWords(content.pricingText, content.pricingPublished);
  return [
    `What we offer: ${content.name}. These are our words, not facts about the company.`,
    `- ${content.oneLiner}`,
    ...content.valueProps.map((text) => `- ${text}`),
    ...(content.productUrl === null ? [] : [`Our page about it: ${content.productUrl}`]),
    ...listed("Proof we have:", content.proofPoints),
    ...(price === null ? [] : [`Our price: ${price}`]),
    ...aimLines(aim),
    ...listed("What they get in return:", content.inReturn ?? []),
    ...(answers.length === 0
      ? []
      : ["What we answered people who asked about it:", ...answerLines(answers)]),
    `Look for: ${GOAL_WORDS[aim.goal].lookFor}.`,
    ...(aim.notOffered.length === 0
      ? []
      : [
          "When a page shows that they need or insist on something we do not offer, put it in findings as what speaks against writing.",
        ]),
  ].join("\n");
}
