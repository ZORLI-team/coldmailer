/** Error codes of the HTTP layer (AC-F003-2 registry). */
import { defineErrorCode } from "@ce/core/errors";

export const HTTP_ERRORS = Object.freeze({
  routeWithoutPermission: defineErrorCode("http.route_without_permission", {
    kind: "permanent",
    status: 500,
    description: "A route was registered without a permission or public.",
  }),
  duplicateRoute: defineErrorCode("http.duplicate_route", {
    kind: "permanent",
    status: 500,
    description: "A route was registered twice.",
  }),
  notConfigured: defineErrorCode("config.not_configured", {
    kind: "permanent",
    status: 503,
    description: "This deployment is not configured yet.",
  }),
});
