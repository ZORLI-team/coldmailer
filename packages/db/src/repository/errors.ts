/** Error codes of the data layer. */
import { defineErrorCode } from "@ce/core/errors";

export const DB_ERRORS = Object.freeze({
  unscopedQuery: defineErrorCode("db.unscoped_query", {
    kind: "permanent",
    status: 500,
    description: "A query did not come from a workspace-scoped repository.",
  }),
  scopeMismatch: defineErrorCode("db.scope_mismatch", {
    kind: "permanent",
    status: 500,
    description: "An event belongs to a different workspace than its unit of work.",
  }),
  alreadyCommitted: defineErrorCode("db.already_committed", {
    kind: "permanent",
    status: 500,
    description: "This unit of work was already committed.",
  }),
  tooManyParameters: defineErrorCode("db.too_many_parameters", {
    kind: "permanent",
    status: 500,
    description:
      "A query binds more values than D1 takes in one statement (D1_BOUND_PARAMETERS_MAX); bind a list as one JSON value with inJsonList, or split the work.",
  }),
  writeFailed: defineErrorCode("db.write_failed", {
    kind: "retryable",
    status: 503,
    description: "The database did not accept the change.",
  }),
});
