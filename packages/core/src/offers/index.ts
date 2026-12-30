/**
 * `@ce/core/offers`: what an agent reads of an offer with its task: what it
 * wants from the people it is written to (CR-254), by the goal it names
 * (`@ce/core/goals`, CR-255), so the one who researches and the one who
 * writes work toward the same thing.
 */
import { RESEARCH_ANSWERS_SHOWN_MAX } from "../constants/index.ts";
import { DEFAULT_GOAL, SELLING, type Goal } from "../goals/index.ts";

/** The goal of a stored offer; one saved before goals existed sells. */
export const goalOf = (stored: string | null | undefined): string => stored ?? DEFAULT_GOAL;

/** What an offer asks for, as every step after it reads it. */
export interface OfferAim extends Pick<Goal, "sells" | "want" | "lookFor"> {
  /** The goal's key. */
  readonly goal: string;
  /** What we ask them to do, in the workspace's own words. */
  readonly ask: string | null;
  readonly notOffered: readonly string[];
}

/** The aim of an offer with this goal. */
export const aimFor = (
  { key, sells, want, lookFor }: Goal,
  ask: string | null,
  notOffered: readonly string[],
): OfferAim => ({ goal: key, sells, want, lookFor, ask, notOffered });

/** The aim of an offer that says nothing about it: it sells. */
export const PLAIN_AIM: OfferAim = Object.freeze(aimFor(SELLING, null, Object.freeze([])));

/** Whether there is more to say than that it sells, which is what every guide assumes. */
const sayable = ({ sells, want }: OfferAim) => !sells || want !== PLAIN_AIM.want;

/** The aim in lines for an agent; none for a plain sale. */
export function aimLines(aim: OfferAim): string[] {
  const { sells, want, ask, notOffered } = aim;
  return [
    ...(sayable(aim) ? [`What we want: ${want}.${sells ? "" : " This is not a sale."}`] : []),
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
