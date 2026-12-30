/** Error codes of prospect import (F-036). */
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
  unknownAttribute: defineErrorCode("import.unknown_attribute", {
    kind: "permanent",
    status: 422,
    description:
      "The attributes name one that is not in use for companies or people in this workspace (CR-261).",
  }),
  companyNotFound: defineErrorCode("company.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such company in this workspace.",
  }),
  partMissing: defineErrorCode("import.part_missing", {
    kind: "permanent",
    status: 500,
    description:
      "The rest of this import's file is gone. Import the file again: what is in already is skipped.",
  }),
  stillRunning: defineErrorCode("import.still_running", {
    kind: "permanent",
    status: 409,
    description: "This import is still adding companies. Undo it once it is done.",
  }),
  importNotFound: defineErrorCode("import.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such import in this workspace.",
  }),
});
