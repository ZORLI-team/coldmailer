/**
 * The failures a mailbox adapter reports. Every adapter maps its provider's
 * answers onto these codes, so the coordinator handles Gmail, Microsoft 365
 * and SMTP/IMAP alike: `retryable` codes are retried along
 * RETRY_DELAYS_SECONDS, `mail.unauthorized` asks the coordinator to refresh
 * the token (or the owner to reconnect), the rest are permanent.
 * `mail.outcome_unknown` is a failure after the message was handed over:
 * it may have gone out, so it is never sent again on its own (CR-139).
 */
import { defineErrorCode } from "@ce/core/errors";

export const MAIL_ERRORS = Object.freeze({
  unauthorized: defineErrorCode("mail.unauthorized", {
    kind: "permanent",
    status: 502,
    description:
      "The mail provider refused the mailbox's sign-in. Its token is refreshed, or its owner reconnects it.",
  }),
  rateLimited: defineErrorCode("mail.rate_limited", {
    kind: "retryable",
    status: 503,
    description: "The mail provider asked us to slow down. The call is tried again later.",
  }),
  unavailable: defineErrorCode("mail.unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The mail provider could not be reached or answered with a server error. The call is tried again later.",
  }),
  rejected: defineErrorCode("mail.rejected", {
    kind: "permanent",
    status: 422,
    description:
      "The mail provider refused this message, for example a recipient it does not accept.",
  }),
  insecureTransport: defineErrorCode("mail.insecure_transport", {
    kind: "permanent",
    status: 502,
    description:
      "The mail server did not offer an encrypted connection, so nothing was sent to it. Use port 465, 587 or 993.",
  }),
  badResponse: defineErrorCode("mail.bad_response", {
    kind: "retryable",
    status: 502,
    description: "The mail provider's answer could not be read. The call is tried again later.",
  }),
  outcomeUnknown: defineErrorCode("mail.outcome_unknown", {
    kind: "permanent",
    status: 502,
    description:
      "The message was handed to the mail provider but its answer was lost, so it may have been sent. It is not sent again: it waits for its copy in Sent, or for a person to settle it.",
  }),
});

export type MailErrorCode = (typeof MAIL_ERRORS)[keyof typeof MAIL_ERRORS]["code"];
