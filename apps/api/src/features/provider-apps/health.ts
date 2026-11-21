/**
 * A provider app's health (AC-F017-4): its status, the mailboxes using it,
 * its refresh failures in the last PROVIDER_APP_FAILURE_WINDOW_HOURS and,
 * for Microsoft, the days until its client secret expires.
 *
 * The status, most urgent first: `disabled` (an admin turned it off),
 * `broken` (the provider refused the app's own credentials), `secret_expired`,
 * `testing` (a Google External app in Testing: Google ends its sign-ins
 * after 7 days, so its mailboxes need reconnecting), `secret_expiring`
 * (within PROVIDER_APP_SECRET_WARN_DAYS), then `active`.
 */
import { PROVIDER_APP_SECRET_WARN_DAYS } from "@ce/core/constants";
import type { Row } from "@ce/db";
import type { providerApps } from "@ce/db";

export const HEALTH_STATUSES = Object.freeze([
  "active",
  "testing",
  "secret_expiring",
  "secret_expired",
  "broken",
  "disabled",
] as const);
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

type HealthFields = Pick<
  Row<typeof providerApps>,
  "provider" | "audience" | "publishingStatus" | "secretExpiresAt" | "disabledAt" | "brokenAt"
>;

/** Whole days until the secret expires (0 on the day, negative after); null when unknown. */
export function secretExpiresInDays(app: HealthFields, now: number): number | null {
  if (app.provider !== "microsoft" || app.secretExpiresAt === null) return null;
  return Math.ceil((app.secretExpiresAt - now) / MS_PER_DAY);
}

export function healthStatus(app: HealthFields, now: number): HealthStatus {
  if (app.disabledAt !== null) return "disabled";
  if (app.brokenAt !== null) return "broken";
  const days = secretExpiresInDays(app, now);
  if (days !== null && days <= 0) return "secret_expired";
  if (
    app.provider === "google" &&
    app.audience === "external" &&
    app.publishingStatus === "testing"
  )
    return "testing";
  if (days !== null && days <= PROVIDER_APP_SECRET_WARN_DAYS) return "secret_expiring";
  return "active";
}

/** Whether members may connect mailboxes through it. */
export function isUsable(status: HealthStatus): boolean {
  return status !== "disabled" && status !== "broken" && status !== "secret_expired";
}
