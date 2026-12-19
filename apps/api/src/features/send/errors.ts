/** Error codes of the send interface (F-024). */
import { defineErrorCode } from "@ce/core/errors";

export const SEND_ERRORS = Object.freeze({
  templateNotFound: defineErrorCode("send.template_not_found", {
    kind: "permanent",
    status: 404,
    description: "The template named for this message is not in the workspace.",
  }),
  noAdapter: defineErrorCode("send.no_adapter", {
    kind: "permanent",
    status: 503,
    description: "No mail adapter for this mailbox's provider is installed on this server.",
  }),
  credentialsUnavailable: defineErrorCode("send.credentials_unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The mailbox's sign-in could not be used just now (it needs reconnecting, or a refresh failed).",
  }),
  recipientNotAllowed: defineErrorCode("send.recipient_not_allowed", {
    kind: "permanent",
    status: 403,
    description:
      "This server only mails the addresses and domains in SEND_RECIPIENT_ALLOWLIST, and a recipient is not on it.",
  }),
  credentialsMissing: defineErrorCode("send.credentials_missing", {
    kind: "permanent",
    status: 409,
    description: "The mailbox has no saved password or servers; its owner should reconnect it.",
  }),
});
