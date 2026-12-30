/** Error codes of wins (CR-255). */
import { defineErrorCode } from "@ce/core/errors";

export const WIN_ERRORS = Object.freeze({
  notFound: defineErrorCode("win.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such win in this workspace.",
  }),
  subjectUnknown: defineErrorCode("win.subject_unknown", {
    kind: "permanent",
    status: 404,
    description: "There is no such company or person in this workspace.",
  }),
  unknown: defineErrorCode("win.unknown", {
    kind: "permanent",
    status: 422,
    description: "The goal has no win with this key. The goal lists its wins.",
  }),
  notCheckable: defineErrorCode("win.not_checkable", {
    kind: "permanent",
    status: 422,
    description:
      "The win says no way to check it, so nobody can wait for it. Record it once it is true.",
  }),
});
