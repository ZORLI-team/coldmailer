/**
 * `@ce/core/offers`: what an offer wants from the people it is written to
 * (CR-254). A sale is one goal of several: the others ask for a
 * partnership, a mention, a collaboration or an affiliate. The words here
 * are what an agent reads with its task, so the one who researches and the
 * one who writes work toward the same thing.
 */
import { RESEARCH_ANSWERS_SHOWN_MAX } from "../constants/index.ts";
import type { OfferGoal } from "../kinds/index.ts";

export { OFFER_GOALS, type OfferGoal } from "../kinds/index.ts";

/** What offers saved before goals existed are for. */
export const DEFAULT_OFFER_GOAL: OfferGoal = "sell";

export interface GoalWords {
  /** What we want, as the end of "We want ...". */
  readonly want: string;
  /** What makes a company or a person right for it. */
  readonly lookFor: string;
}

export const GOAL_WORDS: Readonly<Record<OfferGoal, GoalWords>> = Object.freeze({
  sell: {
    want: "them to buy what the offer describes",
    lookFor: "a problem of theirs that the offer solves, and a sign that they have it now",
  },
  partner: {
    want: "a partnership with them, not a sale",
    lookFor:
      "customers like ours whom they serve with something else, partners they already have, and who there looks after partnerships",
  },
  mention: {
    want: "them to mention or link to us in something they publish, not a sale",
    lookFor:
      "the exact article or page where we would belong, what it says now, when it was last changed, who wrote it, and whether it names us already",
  },
  collaborate: {
    want: "to make something together, such as a webinar, an article or an event, not a sale",
    lookFor:
      "what they make and for whom, an audience that overlaps with ours, and work they did with others before",
  },
  affiliate: {
    want: "them to recommend us to their audience as an affiliate, not a sale",
    lookFor:
      "who their audience is, whether they recommend products like ours, and whether they do so as an affiliate already",
  },
});

/** The goal of a stored offer; one saved before goals existed sells. */
export const goalOf = (stored: OfferGoal | null | undefined): OfferGoal =>
  stored ?? DEFAULT_OFFER_GOAL;

/** What an offer asks for, as every step after it reads it. */
export interface OfferAim {
  readonly goal: OfferGoal;
  /** What we ask them to do, in the workspace's own words. */
  readonly ask: string | null;
  readonly notOffered: readonly string[];
}

/** The aim of an offer that says nothing about it: it sells. */
export const PLAIN_AIM: OfferAim = Object.freeze({
  goal: DEFAULT_OFFER_GOAL,
  ask: null,
  notOffered: Object.freeze([]),
});

/** The aim in lines for an agent; none for a plain sale, which is what every guide assumes. */
export function aimLines({ goal, ask, notOffered }: OfferAim): string[] {
  return [
    ...(goal === DEFAULT_OFFER_GOAL ? [] : [`What we want: ${GOAL_WORDS[goal].want}.`]),
    ...(ask === null ? [] : [`What we ask them to do: ${ask}`]),
    ...(notOffered.length === 0
      ? []
      : [
          "What we do not offer or agree to. Never offer, promise or hint at any of it:",
          ...notOffered.map((item) => `- ${item}`),
        ]),
  ];
}

/** What a researcher may know of the price: its words when published, else only that it is not. Null when nothing is saved. */
export function priceWords(text: string | null, published: boolean): string | null {
  if (text === null) return null;
  return published ? text : "not published, so never name one";
}

/** The approved answers as an agent reads them, the first RESEARCH_ANSWERS_SHOWN_MAX of them, and where the rest are. */
export function answerLines(
  answers: readonly { readonly question: string; readonly answer: string }[],
): string[] {
  const flat = (text: string) => text.replace(/\s+/g, " ").trim();
  return [
    ...answers
      .slice(0, RESEARCH_ANSWERS_SHOWN_MAX)
      .map(({ question, answer }) => `- ${flat(question)} ${flat(answer)}`),
    ...(answers.length > RESEARCH_ANSWERS_SHOWN_MAX
      ? ["- There are more answers: `get_offer` reads them all."]
      : []),
  ];
}
