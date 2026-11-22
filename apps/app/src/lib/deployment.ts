/**
 * Where this deployment stands, from the API's `/config.json`: ready (BuildBase
 * is set up, so people can sign in) or waiting for first-run setup (F-009),
 * when the API answers `config.not_configured` naming only BuildBase's ids.
 * Any other failure is a real problem the start-up screen explains.
 */
import type { ApiError, Schemas } from "@ce/client";

export interface BuildBasePublic {
  serverUrl: string;
  orgId: string;
  clientId: string;
}

export type Deployment =
  | { status: "ready"; apiBaseUrl: string; buildbase: BuildBasePublic }
  | { status: "setup"; apiBaseUrl: string };

/** The variables first-run setup replaces (apps/api runtime config). */
const SET_BY_SETUP: ReadonlySet<string> = new Set(["BUILDBASE_ORG_ID", "BUILDBASE_CLIENT_ID"]);

export const NOT_CONFIGURED = "config.not_configured";
export const SETUP_REQUIRED = "setup.required";

export function readyDeployment(config: Schemas.PublicConfig): Deployment {
  return { status: "ready", apiBaseUrl: config.apiBaseUrl, buildbase: config.buildbase };
}

/** Whether the API's failure only means first-run setup has not happened. */
export function waitsForSetup(error: ApiError): boolean {
  if (error.is(SETUP_REQUIRED)) return true;
  if (!error.is(NOT_CONFIGURED)) return false;
  const missing = error.details["missing"];
  return (
    Array.isArray(missing) &&
    missing.length > 0 &&
    missing.every((name) => typeof name === "string" && SET_BY_SETUP.has(name))
  );
}
