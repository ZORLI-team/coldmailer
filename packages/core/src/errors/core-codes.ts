/** Error codes shared by every feature. Feature-specific codes live with their feature. */
import { defineErrorCode } from "./codes.ts";

export const CORE_ERRORS = Object.freeze({
  unexpected: defineErrorCode("internal.unexpected", {
    kind: "retryable",
    status: 500,
    description: "Something went wrong on our side.",
  }),
  invalidInput: defineErrorCode("validation.invalid_input", {
    kind: "permanent",
    status: 400,
    description: "The request is not valid.",
  }),
  malformedMessage: defineErrorCode("event.malformed_message", {
    kind: "poison",
    status: 500,
    description: "A queued message could not be read.",
  }),
  invalidId: defineErrorCode("id.invalid", {
    kind: "permanent",
    status: 400,
    description: "The id is not valid.",
  }),
  unknownIdPrefix: defineErrorCode("id.unknown_prefix", {
    kind: "permanent",
    status: 500,
    description: "The id prefix is not registered.",
  }),
  idClockExhausted: defineErrorCode("id.clock_exhausted", {
    kind: "retryable",
    status: 503,
    description: "Too many ids in one millisecond.",
  }),
  signedOut: defineErrorCode("auth.signed_out", {
    kind: "permanent",
    status: 401,
    description: "Sign in to continue.",
  }),
  forbidden: defineErrorCode("auth.forbidden", {
    kind: "permanent",
    status: 403,
    description: "You do not have permission to do this.",
  }),
  notFound: defineErrorCode("resource.not_found", {
    kind: "permanent",
    status: 404,
    description: "Not found.",
  }),
  conflict: defineErrorCode("resource.conflict", {
    kind: "permanent",
    status: 409,
    description: "This changed since you loaded it.",
  }),
  rateLimited: defineErrorCode("dependency.rate_limited", {
    kind: "retryable",
    status: 429,
    description: "An outside service asked us to slow down.",
  }),
  unavailable: defineErrorCode("dependency.unavailable", {
    kind: "retryable",
    status: 503,
    description: "An outside service is not answering.",
  }),
});
