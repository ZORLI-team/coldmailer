/** An offer as the research skill says it (CR-181, CR-254). */
import { answerLines, DEFAULT_OFFER_GOAL, GOAL_WORDS, priceWords } from "@ce/core/offers";
import type { SkillOffer } from "./profile.ts";
import { field } from "./text.ts";

const one = (value: string | null): string[] => (value === null ? [] : [value]);

/** What the offer is and wants, in a few lines. */
export function offerLines(offer: SkillOffer): string[] {
  return [
    ...field("What it is", [offer.oneLiner]),
    ...field("Site", one(offer.productUrl)),
    ...(offer.goal === DEFAULT_OFFER_GOAL
      ? []
      : field("What we want", [`${GOAL_WORDS[offer.goal].want} (\`${offer.goal}\`)`])),
    ...field("Look for", [GOAL_WORDS[offer.goal].lookFor]),
    ...field("What we ask them to do", one(offer.ask)),
    ...field("What it does for them", offer.valueProps),
    ...field("What they get in return", offer.inReturn),
    ...field("Not offered, never to be promised", offer.notOffered),
    ...field("Proof", offer.proofPoints),
    ...field("Price", one(priceWords(offer.pricing.text, offer.pricing.published))),
  ];
}

/** All that is saved about it, for the persona it is for. */
export function wholeOffer(offer: SkillOffer): string[] {
  return [
    ...field("Name", [offer.name]),
    ...offerLines(offer),
    ...(offer.answers.length === 0
      ? []
      : [
          "",
          "What people asked about it, and the approved answers:",
          "",
          ...answerLines(offer.answers),
        ]),
  ];
}
