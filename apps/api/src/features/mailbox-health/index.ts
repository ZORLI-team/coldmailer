/**
 * The Mailboxes screen's API (T-040; F-018, F-021): each mailbox's health and
 * sending, pausing one (CR-168), resuming a paused one (CR-045), and its own bounce limits (CR-183). Registered at
 * `/v1/mailboxes` in `src/http/routes/index.ts`, beside the connection routes.
 */
import type { ApiRoute } from "../../http/registry.ts";
import {
  listMailboxHealthRoute,
  pauseMailboxRoute,
  resumeMailboxRoute,
  saveBounceLimitsRoute,
} from "./http/routes.ts";

export { setHealthViewerResolver, type HealthViewerResolver } from "./http/routes.ts";

export { MAILBOX_HEALTH_ERRORS } from "./errors.ts";
export { HEALTH_STATUSES, listHealth, type MailboxHealthView } from "./health.ts";

export const mailboxHealthRoutes: readonly ApiRoute[] = [
  listMailboxHealthRoute,
  pauseMailboxRoute,
  resumeMailboxRoute,
  saveBounceLimitsRoute,
];
