/** An offer as the research skill says it (CR-181, CR-254). */
import { readyGoal, SELLING, type Goal } from "@ce/core/goals";
import { answerLines, priceWords } from "@ce/core/offers";
import type { SkillGoals, SkillOffer } from "./profile.ts";
import { field } from "./text.ts";

const one = (value: string | null): string[] => (value === null ? [] : [value]);

/** The goal the offer names, as the workspace has it. */
export const goalFor = (offer: SkillOffer, goals: SkillGoals): Goal =>
  goals.get(offer.goal) ?? readyGoal(offer.goal) ?? SELLING;

/** What the offer is and wants, in a few lines. */
export function offerLines(offer: SkillOffer, goals: SkillGoals): string[] {
  const goal = goalFor(offer, goals);
  return [
    ...field("What it is", [offer.oneLiner]),
    ...field("Site", one(offer.productUrl)),
    ...field("What we want", [
      `${goal.want}${goal.sells ? "" : ", not a sale"} (goal \`${goal.key}\`)`,
    ]),
    ...field("Look for", [goal.lookFor]),
    ...field("What we ask them to do", one(offer.ask)),
    ...field("What it does for them", offer.valueProps),
    ...field("What they get in return", offer.inReturn),
    ...field("Not offered, never to be promised", offer.notOffered),
    ...field("Proof", offer.proofPoints),
    ...field("Price", one(priceWords(offer.pricing.text, offer.pricing.published))),
  ];
}

/** All that is saved about it, for the persona it is for. */
export function wholeOffer(offer: SkillOffer, goals: SkillGoals): string[] {
  return [
    ...field("Name", [offer.name]),
    ...offerLines(offer, goals),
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
