/** Error codes of archiving offers, personas, sequences and companies (CR-123, FLOW-9). */
import { defineErrorCode } from "@ce/core/errors";

export const ARCHIVE_ERRORS = Object.freeze({
  inUse: defineErrorCode("archive.in_use", {
    kind: "permanent",
    status: 409,
    description:
      "This is still in use (a campaign that is not archived uses it, or contacts are still being emailed with it); archive the campaign or stop those enrolments first.",
  }),
});
