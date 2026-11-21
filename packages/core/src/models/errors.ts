/** Error codes of the model layer (F-026). */
import { defineErrorCode } from "../errors/index.ts";

export const MODEL_ERRORS = Object.freeze({
  noProfile: defineErrorCode("model.no_profile", {
    kind: "permanent",
    status: 422,
    description:
      "No model chosen for this task can do what it needs; choose one in Settings: models.",
  }),
  notConfigured: defineErrorCode("model.not_configured", {
    kind: "permanent",
    status: 503,
    description:
      "The chosen model cannot be reached: Workers AI needs the Worker's AI binding or an AI Gateway with a key, and other providers need an AI Gateway and their key.",
  }),
  keyMissing: defineErrorCode("model.key_missing", {
    kind: "permanent",
    status: 409,
    description: "The chosen model's provider needs a key that has not been saved.",
  }),
  unknownProvider: defineErrorCode("model.unknown_provider", {
    kind: "permanent",
    status: 422,
    description: "No model provider with that id is installed on this server.",
  }),
  notAllowed: defineErrorCode("model.provider_not_allowed", {
    kind: "permanent",
    status: 422,
    description: "Members of this workspace may not use that provider; an admin can allow it.",
  }),
  invalidProfile: defineErrorCode("model.invalid_profile", {
    kind: "permanent",
    status: 422,
    description: "The model choice does not fit its provider or level.",
  }),
  spendCapReached: defineErrorCode("model.spend_cap_reached", {
    kind: "permanent",
    status: 429,
    description:
      "The workspace reached its monthly AI spend cap; an admin can raise it in Settings: models.",
  }),
  refused: defineErrorCode("model.refused", {
    kind: "permanent",
    status: 502,
    description: "The model provider refused the call; check the saved key and the model name.",
  }),
  unavailable: defineErrorCode("model.unavailable", {
    kind: "retryable",
    status: 502,
    description: "The model provider did not answer in time or failed; the call can be retried.",
  }),
  invalidOutput: defineErrorCode("model.invalid_output", {
    kind: "permanent",
    status: 502,
    description: "The model's answer did not match the shape asked for, even when asked again.",
  }),
});
