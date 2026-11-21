/** Error codes of console-managed settings (F-010). */
import { defineErrorCode } from "@ce/core/errors";

export const SETTINGS_ERRORS = Object.freeze({
  unknownSection: defineErrorCode("setting.unknown_section", {
    kind: "permanent",
    status: 404,
    description: "There is no settings section with this name.",
  }),
  instanceOnly: defineErrorCode("setting.instance_only", {
    kind: "permanent",
    status: 409,
    description:
      "This section applies to the whole instance. Change it on its instance settings instead.",
  }),
  overLimit: defineErrorCode("setting.over_limit", {
    kind: "permanent",
    status: 422,
    description:
      "This value goes past a limit set for the instance. Choose a value within the limit, or ask an instance admin to change it.",
  }),
  invalidSection: defineErrorCode("setting.invalid_section", {
    kind: "permanent",
    status: 500,
    description: "A settings section is defined wrongly.",
  }),
});
