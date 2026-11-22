/** Error codes of the inbound sync (F-025). */
import { defineErrorCode } from "@ce/core/errors";

export const INBOUND_ERRORS = Object.freeze({
  noAdapter: defineErrorCode("inbound.no_adapter", {
    kind: "permanent",
    status: 503,
    description: "No mail adapter for this mailbox's provider is installed on this server.",
  }),
  credentialsUnavailable: defineErrorCode("inbound.credentials_unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "The mailbox's sign-in could not be used just now (it needs reconnecting, or a refresh failed).",
  }),
  credentialsMissing: defineErrorCode("inbound.credentials_missing", {
    kind: "permanent",
    status: 409,
    description: "The mailbox has no saved password or servers; its owner should reconnect it.",
  }),
  storeConflict: defineErrorCode("inbound.store_conflict", {
    kind: "retryable",
    status: 409,
    description: "A thread or message was stored by another reader at the same moment; read again.",
  }),
});
