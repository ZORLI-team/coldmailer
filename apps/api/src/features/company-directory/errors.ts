/** Error codes of the company directory (CR-195). */
import { defineErrorCode } from "@ce/core/errors";

export const DIRECTORY_ERRORS = Object.freeze({
  notLoaded: defineErrorCode("company_directory.not_loaded", {
    kind: "permanent",
    status: 404,
    description:
      "This instance has no company list yet. Its operator loads one with scripts/company-directory.mjs.",
  }),
  unknownCountry: defineErrorCode("company_directory.unknown_country", {
    kind: "permanent",
    status: 404,
    description: "The company list has no companies in this country.",
  }),
  unknownKind: defineErrorCode("company_directory.unknown_kind", {
    kind: "permanent",
    status: 422,
    description:
      "The company list has no such kind of business in this country. Pick one of the kinds the country lists.",
  }),
  badCursor: defineErrorCode("company_directory.bad_cursor", {
    kind: "permanent",
    status: 422,
    description: "The cursor is not one a search answered. Search again from the start.",
  }),
});
