/** Error codes every list shares (CR-208). */
import { defineErrorCode } from "@ce/core/errors";

export const LIST_ERRORS = Object.freeze({
  cursorInvalid: defineErrorCode("list.cursor_invalid", {
    kind: "permanent",
    status: 400,
    description:
      "This cursor is not one this list gave out for this order. Start again without it, or send the same sort as the page it came from.",
  }),
});
