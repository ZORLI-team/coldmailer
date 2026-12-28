/** Error codes of the mailbox tools (CR-163): signatures, the test email and reading on demand. */
import { defineErrorCode } from "@ce/core/errors";

export const MAILBOX_TOOL_ERRORS = Object.freeze({
  signatureNotAllowed: defineErrorCode("signature.not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "A mailbox's signature is changed by the person who connected it, or by an Owner or Admin.",
  }),
  noAddress: defineErrorCode("test_email.no_address", {
    kind: "permanent",
    status: 409,
    description: "Your account has no email address to send the test to.",
  }),
  noStep: defineErrorCode("test_email.no_step", {
    kind: "permanent",
    status: 404,
    description: "The sequence has no email at that position.",
  }),
  wait: defineErrorCode("test_email.wait", {
    kind: "permanent",
    status: 409,
    description:
      "This mailbox may not send right now: it keeps a gap between emails and a daily cap, and a test counts like any other. Try again at `retryAt`.",
  }),
  mailboxPaused: defineErrorCode("test_email.mailbox_paused", {
    kind: "permanent",
    status: 409,
    description:
      "This mailbox's sending is paused or stopped, or it needs reconnecting; fix that on the Mailboxes screen first.",
  }),
  noPlacementMailbox: defineErrorCode("placement.no_mailbox", {
    kind: "permanent",
    status: 409,
    description:
      "A placement test needs another connected mailbox to write to. Connect one you own at another provider, such as a personal Gmail or Yahoo address.",
  }),
  notPlacementMailbox: defineErrorCode("placement.mailbox_not_usable", {
    kind: "permanent",
    status: 422,
    description:
      "A placement test goes only to other mailboxes you may use here, and only while they can be read.",
  }),
  notRead: defineErrorCode("mailbox.not_readable", {
    kind: "permanent",
    status: 409,
    description:
      "This mailbox cannot be read now: it needs reconnecting, waits for a new owner, or is stopped.",
  }),
});
