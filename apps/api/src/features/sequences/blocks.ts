/**
 * What the sequence engine does with a send the checks refused (F-032,
 * AC-F032-3): the stop reason each refusal records, and which refusals only
 * hold the run until the mailbox or domain can send again (CR-123).
 */
import { TEMPLATE_ERRORS } from "@ce/core/templates";
import type { SendBlockReason, SendOutcome } from "../send/index.ts";
import type { StopReason } from "./events.ts";

export const BLOCK_STOPS: Readonly<Record<SendBlockReason, StopReason>> = Object.freeze({
  mailbox_unusable: "mailbox_unhealthy",
  mailbox_paused: "mailbox_unhealthy",
  reconnect_needed: "mailbox_unhealthy",
  mailbox_stopped: "mailbox_unhealthy",
  domain_not_added: "domain_not_ready",
  domain_failing: "domain_not_ready",
  main_domain: "domain_not_ready",
  too_many_mailboxes: "domain_not_ready",
  suppressed: "suppressed",
  template_invalid: "content_invalid",
  slot_empty: "content_invalid",
  lint_failed: "content_invalid",
  recipient_not_allowed: "suppressed",
});

/**
 * Refusals a person can fix without touching the enrolment: the mailbox is
 * paused, needs reconnecting or is not connected, or its domain fails its
 * checks or was removed. The enrolment pauses (`sending_blocked`) and tries
 * again after SEQUENCE_BLOCKED_RETRY_HOURS, or sooner when the mailbox or
 * domain is back (`sendingUnblocker`), instead of stopping for good (CR-123).
 */
const RECOVERABLE_BLOCKS: ReadonlySet<SendBlockReason> = new Set<SendBlockReason>([
  "mailbox_unusable",
  "mailbox_paused",
  "reconnect_needed",
  "domain_not_added",
  "domain_failing",
  // A server with a recipient allowlist (staging) holds its runs rather than ending them (CR-139).
  "recipient_not_allowed",
]);

/** Whether a refused send only holds the run; a company or mailbox tag left empty does too (CR-164). */
export function holdsRun(outcome: Extract<SendOutcome, { outcome: "blocked" }>): boolean {
  return (
    RECOVERABLE_BLOCKS.has(outcome.reason) || outcome.code === TEMPLATE_ERRORS.mergeTagEmpty.code
  );
}
