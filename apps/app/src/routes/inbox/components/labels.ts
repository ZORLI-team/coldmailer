/**
 * The inbox's words for the API's values: triage intents with the tone their
 * chip takes, filters, views, draft states and the checks a draft can fail.
 * Colour only sorts; every chip shows its word.
 */
import type { StatusChipProps } from "@ce/ui";
import type { InboxWord } from "./messages.ts";
import type { InboxFilter, InboxThread, InboxView } from "../queries.ts";

type Tone = NonNullable<StatusChipProps["tone"]>;

export const INTENTS = [
  "interested",
  "meeting_request",
  "question",
  "objection",
  "not_now",
  "not_interested",
  "out_of_office",
  "referral",
  "wrong_person",
  "unsubscribe",
  "auto_reply",
  "bounce",
] as const;

export type Intent = (typeof INTENTS)[number];

/** The intents a person may pick (bounces are found by rules only). */
export const PICKABLE_INTENTS = INTENTS.filter((intent) => intent !== "bounce");

const INTENT_TONE: Readonly<Record<Intent, Tone>> = {
  interested: "positive",
  meeting_request: "positive",
  question: "accent",
  objection: "caution",
  not_now: "waiting",
  not_interested: "neutral",
  out_of_office: "neutral",
  referral: "accent",
  wrong_person: "neutral",
  unsubscribe: "critical",
  auto_reply: "neutral",
  bounce: "critical",
};

export function isIntent(value: string | null | undefined): value is Intent {
  return INTENTS.some((intent) => intent === value);
}

export function intentKey(intent: Intent): InboxWord {
  return `inbox.intent.${intent}`;
}

export function intentTone(intent: Intent): Tone {
  return INTENT_TONE[intent];
}

/** Where the answer to a thread stands (CR-204). */
export const REPLY_TONE: Readonly<Record<NonNullable<InboxThread["reply"]>, Tone>> = {
  with_agent: "accent",
  needs_approval: "waiting",
  needs_input: "caution",
  sending: "positive",
};

export const VIEWS: readonly InboxView[] = ["mine", "team", "all"];

export function viewKey(view: InboxView): InboxWord {
  return `inbox.view.${view}`;
}

/** The pills always shown, in order; intents with threads show between them. */
export const LEADING_FILTERS: readonly InboxFilter[] = ["needs_reply", "needs_review"];

export function filterKey(filter: InboxFilter): InboxWord {
  if (filter === "all" || filter === "needs_reply" || filter === "needs_review")
    return `inbox.filter.${filter}`;
  return intentKey(filter);
}

export const DRAFT_CHECKS = [
  "unknown_source",
  "prospect_claim_uncited",
  "product_claim_unmatched",
  "unsupported_figure",
  "price_not_published",
  "commitment_conflict",
  "price_currency_differs",
  "link_not_allowed",
  "question_unanswered",
  "too_long",
  "wrong_language",
  "signature_in_body",
  "banned_phrase",
  "no_next_step",
] as const;

type DraftCheck = (typeof DRAFT_CHECKS)[number];

function isDraftCheck(value: string): value is DraftCheck {
  return DRAFT_CHECKS.some((check) => check === value);
}

/** What a failed check means, in words; an unknown one gets a general line. */
export function checkKey(check: string): InboxWord {
  return isDraftCheck(check) ? `inbox.check.${check}` : "inbox.check.other";
}
