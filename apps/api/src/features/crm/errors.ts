/** The CRM feature's own failures; the adapters' are `crm.key_refused`, `crm.unavailable` and `crm.bad_answer`. */
import { defineErrorCode } from "@ce/core/errors";

export const CRM_FEATURE_ERRORS = Object.freeze({
  notEnabled: defineErrorCode("crm.not_enabled", {
    kind: "permanent",
    status: 409,
    description:
      "This CRM is off for the workspace: an admin saves the workspace's own key and turns it on in settings first.",
  }),
});
