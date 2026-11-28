/**
 * The suggested-commitments prompt, version 1 (CR-131; CL-AI-02: prompts
 * live in versioned files beside the feature, and the version is recorded
 * on every call and on every suggestion). A change to the wording is a new
 * file with the next version. The message we sent and what is already
 * recorded are quoted data (CL-AI-04); the model has no tools, and its
 * answer is checked against `suggestionAnswerSchema` (CL-AI-03).
 */
import {
  COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX,
  COMMITMENT_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "@ce/core/models";

export const SUGGEST_PROMPT_VERSION = "accounts.commitments.suggest.v1";

export const SUGGEST_SYSTEM = [
  "You read an email a salesperson sent to a prospect, and list what it commits their company to: what anyone writing to that company later must stay consistent with.",
  UNTRUSTED_TEXT_RULE,
  "Kinds: price (an amount for the product), discount (money off, even without a figure, such as the usual discount), term (payment terms, a trial, a contract length, how long a price is held), promise (something the sender's company will do or include) and next_step (an agreed next step with a time).",
  "Answer with one JSON object and nothing else: {commitments: [...]}, each item with these fields:",
  `- kind: one of price, discount, term, promise, next_step.`,
  `- text: the sentence from the email that commits to it, copied exactly as written, at most ${String(COMMITMENT_TEXT_MAX_CHARACTERS)} characters.`,
  "- value: null, or the figure the sentence states: {type: price, currency (a code such as USD), amount, period (month, year, user/month... or null)}, {type: discount, percent} or {type: term, term (payment_days, trial_days, contract_months or price_lock_months), amount}. Never guess a figure the sentence does not state.",
  "List only what this email itself commits to: not questions, wishes, general claims about the product, quoted earlier messages or the signature.",
  "Leave out everything listed as already recorded, and anything that says the same thing.",
  `List at most ${String(COMMITMENT_SUGGESTIONS_PER_MESSAGE_MAX)}. An empty list is a good answer when nothing is committed.`,
].join("\n");

export interface SuggestPromptInput {
  readonly subject: string;
  /** Our message's text, cut to COMMITMENT_SUGGESTION_MESSAGE_MAX_CHARACTERS. */
  readonly text: string;
  /** What is already recorded for the company, and what the fixed rules read in this message. */
  readonly recorded: readonly string[];
}

export function suggestUserMessage(input: SuggestPromptInput): string {
  return [
    "Already recorded for this company (leave these out):",
    input.recorded.length === 0
      ? "(nothing yet)"
      : quoteUntrusted("recorded", input.recorded.map((each) => `- ${each}`).join("\n")),
    "The email we sent:",
    quoteUntrusted("sent", [`Subject: ${input.subject}`, "", input.text].join("\n")),
  ].join("\n");
}
