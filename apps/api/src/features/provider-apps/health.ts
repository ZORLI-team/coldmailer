/**
 * A provider app's health (AC-F017-4): its status, the mailboxes using it
 * and its refresh failures in the last PROVIDER_APP_FAILURE_WINDOW_HOURS.
 *
 * The status, most urgent first: `unsupported` (a Microsoft app added before
 * CR-146: nothing connects through it any more), `disabled` (an admin turned
 * it off), `broken` (the provider refused the app's own credentials),
 * `testing` (a Google External app in Testing: Google ends its sign-ins
 * after 7 days, so its mailboxes need reconnecting), then `active`.
 */
import type { Row } from "@ce/db";
import type { providerApps } from "@ce/db";

export const HEALTH_STATUSES = Object.freeze([
  "active",
  "testing",
  "broken",
  "disabled",
  "unsupported",
] as const);
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

type HealthFields = Pick<
  Row<typeof providerApps>,
  "provider" | "audience" | "publishingStatus" | "disabledAt" | "brokenAt"
>;

export function healthStatus(app: HealthFields): HealthStatus {
  if (app.provider !== "google") return "unsupported";
  if (app.disabledAt !== null) return "disabled";
  if (app.brokenAt !== null) return "broken";
  if (app.audience === "external" && app.publishingStatus === "testing") return "testing";
  return "active";
}

/** Whether members may connect mailboxes through it. */
export function isUsable(status: HealthStatus): boolean {
  return status === "active" || status === "testing";
}
