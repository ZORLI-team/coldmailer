/**
 * How the setup page is let in (F-009): with the setup code from the API's
 * Worker logs, or the SETUP_TOKEN override (D-024), until the first admin
 * signs in, then only as a signed-in instance admin (AC-F009-3, AC-F009-4).
 * The code stays in memory on this page, never in storage; the API keeps its
 * own HttpOnly proof for the sign-in that follows.
 */
import { isApiError, type ApiError, type Schemas } from "@ce/client";

export type SetupAccess = { via: "token"; token: string } | { via: "admin" };
export type SetupStatus = Schemas.SetupStatus;

/** The token part of a setup request body. */
export function accessBody(access: SetupAccess): { token?: string } {
  return access.via === "token" ? { token: access.token } : {};
}

/** The fields BuildBase refused (`setup.credentials_refused`), by body name. */
export function refusedFields(error: ApiError | null): ReadonlySet<string> {
  if (!isApiError(error, "setup.credentials_refused")) return new Set();
  const fields = error.details["fields"];
  return new Set(Array.isArray(fields) ? fields.map(String) : []);
}

/** The public BuildBase API most organisations use; setup may name another. */
export const BUILDBASE_DEFAULT_SERVER_URL = "https://api.console.buildbase.app";
