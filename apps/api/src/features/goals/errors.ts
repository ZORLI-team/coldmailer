/** Error codes of goals (CR-255). */
import { defineErrorCode } from "@ce/core/errors";

export const GOAL_ERRORS = Object.freeze({
  notFound: defineErrorCode("goal.not_found", {
    kind: "permanent",
    status: 404,
    description: "There is no such goal in this workspace.",
  }),
  tooMany: defineErrorCode("goal.too_many", {
    kind: "permanent",
    status: 422,
    description: "The workspace has made as many goals as it may (GOALS_MAX).",
  }),
  unusable: defineErrorCode("goal.unusable", {
    kind: "permanent",
    status: 422,
    description: "There is no goal with this key in use. List the goals, or make one first.",
  }),
});
