/**
 * `@ce/core/goals`: what outreach can be for (CR-255). A goal says what is
 * wanted from people, what to look for in them, which wins count, what to
 * keep about them and how an agent checks that a win is true. The product
 * comes with a few ready-made ones; a workspace changes them or adds its
 * own under any key, so no code may ask which goal it is: only what the
 * goal says of itself.
 */
import { WIN_CHECK_EVERY_DAYS } from "../constants/index.ts";
import type { OfferGoal } from "../kinds/index.ts";

/** Something that counts as a win for a goal, such as "The link is live". */
export interface GoalWin {
  /** Lower snake_case, unique within the goal; it never changes meaning. */
  readonly key: string;
  readonly name: string;
  /** How an agent finds out that it is true, or null when only a person can say. */
  readonly check: string | null;
  /** Days between two looks while it is not true yet; null when nothing is checked. */
  readonly checkEveryDays: number | null;
}

/** What a kept value can be: an attribute's types without a list of choices. */
export const KEEP_TYPES = Object.freeze(["text", "number", "yes_no", "link"] as const);
export type KeepType = (typeof KEEP_TYPES)[number];
export const KEEP_TARGETS = Object.freeze(["company", "contact"] as const);
export type KeepTarget = (typeof KEEP_TARGETS)[number];

/** What to keep about each company or person: an attribute research fills in. */
export interface GoalKeep {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly appliesTo: KeepTarget;
  readonly valueType: KeepType;
}

export interface GoalContent {
  readonly name: string;
  /** Whether emails for it sell; else they never pitch the product to the reader. */
  readonly sells: boolean;
  /** What we want, as the end of "We want ...". */
  readonly want: string;
  /** What makes a company or a person right for it. */
  readonly lookFor: string;
  /** In the order they happen. */
  readonly wins: readonly GoalWin[];
  readonly keeps: readonly GoalKeep[];
}

export interface Goal extends GoalContent {
  readonly key: string;
}

const said = (key: string, name: string): GoalWin => ({
  key,
  name,
  check: null,
  checkEveryDays: null,
});
const seen = (key: string, name: string, check: string): GoalWin => ({
  key,
  name,
  check,
  checkEveryDays: WIN_CHECK_EVERY_DAYS,
});

/** The goals every workspace starts with. */
export const READY_GOALS: Readonly<Record<OfferGoal, GoalContent>> = Object.freeze({
  sell: {
    name: "Sell",
    sells: true,
    want: "them to buy what the offer describes",
    lookFor: "a problem of theirs that the offer solves, and a sign that they have it now",
    wins: [said("customer", "Became a customer")],
    keeps: [],
  },
  partner: {
    name: "Partnership",
    sells: false,
    want: "a partnership with them",
    lookFor:
      "customers like ours whom they serve with something else, partners they already have, and who there looks after partnerships",
    wins: [
      said("agreed", "Agreed to partner"),
      seen(
        "listed",
        "They list us",
        "Open their site and find where it names partners or integrations. It is true when one of those pages names us.",
      ),
    ],
    keeps: [
      {
        key: "partner_page",
        title: "Partner page",
        description: "Their page about partners or integrations, where we would be listed.",
        appliesTo: "company",
        valueType: "link",
      },
    ],
  },
  mention: {
    name: "Mention or link",
    sells: false,
    want: "them to mention or link to us in something they publish",
    lookFor:
      "the exact article or page where we would belong, what it says now, when it was last changed, who wrote it, and whether it names us already",
    wins: [
      said("agreed", "Said yes to a mention"),
      seen(
        "live",
        "The mention is live",
        "Open the article kept for this person. Without one, look on their site for a page that names us. It is true when the page names us or links to our site.",
      ),
    ],
    keeps: [
      {
        key: "article_url",
        title: "Article",
        description:
          "The exact article or page of theirs where we would belong. Say which article you mean by its title when you write to them.",
        appliesTo: "contact",
        valueType: "link",
      },
    ],
  },
  collaborate: {
    name: "Collaboration",
    sells: false,
    want: "to make something together, such as a webinar, an article or an event",
    lookFor:
      "what they make and for whom, an audience that overlaps with ours, and work they did with others before",
    wins: [
      said("agreed", "Agreed to make something"),
      seen(
        "published",
        "It is published",
        "Look on their site and ours for what we agreed to make together. It is true when a page shows it and names us both.",
      ),
    ],
    keeps: [],
  },
  affiliate: {
    name: "Affiliate",
    sells: false,
    want: "them to recommend us to their audience as an affiliate",
    lookFor:
      "who their audience is, whether they recommend products like ours, and whether they do so as an affiliate already",
    wins: [
      said("joined", "Joined as an affiliate"),
      seen(
        "promoting",
        "They recommend us",
        "Look on their site and public channels for where they recommend us. It is true when a page they publish recommends us by name.",
      ),
    ],
    keeps: [],
  },
});

/** What offers saved before goals existed are for. */
export const DEFAULT_GOAL: OfferGoal = "sell";

/** The ready-made goal with this key, or null for one a workspace made. */
export function readyGoal(key: string): Goal | null {
  const found = Object.entries(READY_GOALS).find(([ready]) => ready === key);
  return found === undefined ? null : { key, ...found[1] };
}

export const SELLING: Goal = Object.freeze({ key: DEFAULT_GOAL, ...READY_GOALS.sell });

/** The wins of a goal that an agent can check. */
export const checkable = (
  win: GoalWin,
): win is GoalWin & { readonly check: string; readonly checkEveryDays: number } =>
  win.check !== null && win.checkEveryDays !== null;
