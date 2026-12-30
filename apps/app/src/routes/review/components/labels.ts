/** The words for the review queue's codes: reject reasons, failed checks, address states, proposals. */
import type { ReviewWord } from "./messages.ts";
import type { Proposal, RejectReason, ReviewItem } from "../queries.ts";

export const REJECT_REASONS: readonly RejectReason[] = [
  "not_a_fit",
  "wrong_person",
  "already_customer",
];

export const REASON_KEYS: Readonly<Record<RejectReason, ReviewWord>> = {
  not_a_fit: "review.reject.not_a_fit",
  wrong_person: "review.reject.wrong_person",
  already_customer: "review.reject.already_customer",
};

/** Why the agent says to write now (CR-189). */
export const WHY_NOW_KEYS: Readonly<Record<NonNullable<ReviewItem["whyNow"]>, ReviewWord>> = {
  said_so: "review.whyNow.said_so",
  something_changed: "review.whyNow.something_changed",
  seen_in_their_work: "review.whyNow.seen_in_their_work",
  uses_a_tool: "review.whyNow.uses_a_tool",
  like_our_customers: "review.whyNow.like_our_customers",
};

/** The same when the offer wants something other than a sale (CR-262). */
export const OTHER_AIM_WHY_NOW_KEYS: typeof WHY_NOW_KEYS = {
  said_so: "review.whyNow.other.said_so",
  something_changed: "review.whyNow.other.something_changed",
  seen_in_their_work: "review.whyNow.other.seen_in_their_work",
  uses_a_tool: "review.whyNow.other.uses_a_tool",
  like_our_customers: "review.whyNow.other.like_our_customers",
};

/** The reasons as the Reject menu lists them (CR-123, UI-11). */
export const MENU_KEYS: Readonly<Record<RejectReason, ReviewWord>> = {
  not_a_fit: "review.reject.menu.not_a_fit",
  wrong_person: "review.reject.menu.wrong_person",
  already_customer: "review.reject.menu.already_customer",
};

const STATUS_KEYS: Readonly<Record<string, ReviewWord>> = {
  valid: "review.address.valid",
  risky: "review.address.risky",
  invalid: "review.address.invalid",
  unchecked: "review.address.unchecked",
};

/** Valid addresses whose mailbox no one checked: only the domain or its pattern was (CR-171). */
const MAILBOX_UNCHECKED_KEYS: Readonly<Record<string, ReviewWord>> = {
  imported: "review.address.imported",
  given_by_agent: "review.address.givenByAgent",
  pattern_match: "review.address.patternMatch",
  given_in_reply: "review.address.givenInReply",
};

/** The words for a valid address whose mailbox was not checked, or null for any other. */
export function mailboxUncheckedKey(status: string, reason: string): ReviewWord | null {
  return status === "valid" ? (MAILBOX_UNCHECKED_KEYS[reason] ?? null) : null;
}

export function addressStatusKey(status: string): ReviewWord {
  return STATUS_KEYS[status] ?? "review.address.unchecked";
}

const SOURCE_KEYS: Readonly<Record<string, ReviewWord>> = {
  page: "review.address.fromPage",
  pattern: "review.address.fromPattern",
  finder: "review.address.fromFinder",
  import: "review.address.fromImport",
  agent: "review.address.fromAgent",
};

export function addressSourceKey(source: string): ReviewWord {
  return SOURCE_KEYS[source] ?? "review.address.fromImport";
}

const PROPOSAL_KEYS: Readonly<Record<Proposal["kind"], ReviewWord>> = {
  raise_threshold: "review.proposal.raise_threshold",
  lower_threshold: "review.proposal.lower_threshold",
  widen_size_min: "review.proposal.widen_size_min",
  widen_size_max: "review.proposal.widen_size_max",
  add_location: "review.proposal.add_location",
  add_negative: "review.proposal.add_negative",
  remove_title: "review.proposal.remove_title",
  remove_disqualifier: "review.proposal.remove_disqualifier",
};

export function proposalKey(kind: Proposal["kind"]): ReviewWord {
  return PROPOSAL_KEYS[kind];
}

/** A slot's name as a label: `proof_point` reads "Proof point". */
export function slotLabel(name: string): string {
  const words = name.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
