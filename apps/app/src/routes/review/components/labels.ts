/** The words for the review queue's codes: reject reasons, failed checks, address states, proposals. */
import type { MessageKey } from "../../../messages/index.ts";
import type { Proposal, RejectReason } from "../queries.ts";

export const REJECT_REASONS: readonly RejectReason[] = [
  "not_a_fit",
  "wrong_person",
  "already_customer",
];

export const REASON_KEYS: Readonly<Record<RejectReason, MessageKey>> = {
  not_a_fit: "review.reject.not_a_fit",
  wrong_person: "review.reject.wrong_person",
  already_customer: "review.reject.already_customer",
};

/** The reasons as the Reject menu lists them (CR-123, UI-11). */
export const MENU_KEYS: Readonly<Record<RejectReason, MessageKey>> = {
  not_a_fit: "review.reject.menu.not_a_fit",
  wrong_person: "review.reject.menu.wrong_person",
  already_customer: "review.reject.menu.already_customer",
};

const STATUS_KEYS: Readonly<Record<string, MessageKey>> = {
  valid: "review.address.valid",
  risky: "review.address.risky",
  invalid: "review.address.invalid",
  unchecked: "review.address.unchecked",
};

export function addressStatusKey(status: string): MessageKey {
  return STATUS_KEYS[status] ?? "review.address.unchecked";
}

const SOURCE_KEYS: Readonly<Record<string, MessageKey>> = {
  page: "review.address.fromPage",
  pattern: "review.address.fromPattern",
  finder: "review.address.fromFinder",
  import: "review.address.fromImport",
};

export function addressSourceKey(source: string): MessageKey {
  return SOURCE_KEYS[source] ?? "review.address.fromImport";
}

const PROPOSAL_KEYS: Readonly<Record<Proposal["kind"], MessageKey>> = {
  raise_threshold: "review.proposal.raise_threshold",
  lower_threshold: "review.proposal.lower_threshold",
  widen_size_min: "review.proposal.widen_size_min",
  widen_size_max: "review.proposal.widen_size_max",
  add_location: "review.proposal.add_location",
  add_negative: "review.proposal.add_negative",
  remove_title: "review.proposal.remove_title",
  remove_disqualifier: "review.proposal.remove_disqualifier",
};

export function proposalKey(kind: Proposal["kind"]): MessageKey {
  return PROPOSAL_KEYS[kind];
}

/** A slot's name as a label: `proof_point` reads "Proof point". */
export function slotLabel(name: string): string {
  const words = name.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
