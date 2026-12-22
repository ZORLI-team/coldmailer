/** Error codes of personas (F-034). */
import { defineErrorCode } from "@ce/core/errors";

export const PERSONA_ERRORS = Object.freeze({
  notFound: defineErrorCode("persona.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such persona or version that you may see in this workspace.",
  }),
  versionChanged: defineErrorCode("persona.version_changed", {
    kind: "permanent",
    status: 409,
    description:
      "Someone saved a newer version of this persona; reload it and make the change again.",
  }),
  offerNotFound: defineErrorCode("persona.offer_not_found", {
    kind: "permanent",
    status: 422,
    description: "The offer this persona names is not in this workspace; pick one of its offers.",
  }),
  draftFailed: defineErrorCode("persona.draft_failed", {
    kind: "permanent",
    status: 422,
    description:
      "The agent could not write a persona from this offer (no model could answer, or the monthly AI spend cap is reached). Start from a template or write it by hand, or try again later.",
  }),
});
