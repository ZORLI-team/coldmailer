/** Error codes of prospect import and discovery (F-036). */
import { defineErrorCode } from "@ce/core/errors";

export const IMPORT_ERRORS = Object.freeze({
  csvUnreadable: defineErrorCode("import.csv_unreadable", {
    kind: "permanent",
    status: 422,
    description:
      "The file is not a CSV we can read: a quoted value never ends, or there is no header row. Save it as CSV (comma, semicolon or tab separated) and try again.",
  }),
  tooManyRows: defineErrorCode("import.too_many_rows", {
    kind: "permanent",
    status: 422,
    description:
      "The file or list has more rows than one import takes. Split it and import each part.",
  }),
  tooManyColumns: defineErrorCode("import.too_many_columns", {
    kind: "permanent",
    status: 422,
    description:
      "The file has more columns than an import reads. Remove the columns you do not need.",
  }),
  noDomainColumn: defineErrorCode("import.no_domain_column", {
    kind: "permanent",
    status: 422,
    description:
      "No column gives the company's domain or a person's work address. Pick the column for the domain or the email.",
  }),
  badMapping: defineErrorCode("import.bad_mapping", {
    kind: "permanent",
    status: 422,
    description: "The mapping names a column the file does not have, or one column for two fields.",
  }),
  companyNotFound: defineErrorCode("company.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such company in this workspace.",
  }),
  importNotFound: defineErrorCode("import.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such import in this workspace.",
  }),
  discoveryOff: defineErrorCode("discovery.not_enabled", {
    kind: "permanent",
    status: 409,
    description:
      "This discovery provider is off for the workspace: an admin saves the workspace's own key and turns it on in settings first.",
  }),
  discoveryUnknown: defineErrorCode("discovery.unknown_provider", {
    kind: "permanent",
    status: 404,
    description: "No discovery provider with that name is installed.",
  }),
});
