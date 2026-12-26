/** Data rights failures (F-052): exports that cannot be read yet, and people not found. */
import { defineErrorCode } from "@ce/core/errors";

export const DATA_RIGHTS_ERRORS = Object.freeze({
  exportNotFound: defineErrorCode("data_rights.export_not_found", {
    kind: "permanent",
    status: 404,
    description: "No export with this id in the workspace.",
  }),
  exportNotYours: defineErrorCode("data_rights.export_not_yours", {
    kind: "permanent",
    status: 403,
    description:
      "Only who asked for an export may download it, since it holds their own private mailboxes. Ask for your own.",
  }),
  exportNotReady: defineErrorCode("data_rights.export_not_ready", {
    kind: "permanent",
    status: 409,
    description:
      "The export is still being written, it failed, or its file has expired: read its status first.",
  }),
  exportTooLarge: defineErrorCode("data_rights.export_too_large", {
    kind: "permanent",
    status: 422,
    description: "The workspace holds more than one zip can (4 GiB or 65,535 files, no ZIP64).",
  }),
  exportPersonDeleted: defineErrorCode("data_rights.export_person_deleted", {
    kind: "permanent",
    status: 409,
    description:
      "A person was deleted while the export was being written, so nothing of it was kept. Ask for a new one.",
  }),
  personNotFound: defineErrorCode("data_rights.person_not_found", {
    kind: "permanent",
    status: 404,
    description: "No contact with this id in the workspace.",
  }),
});
