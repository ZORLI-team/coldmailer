/**
 * Provider apps (F-017): any number of Google and Microsoft OAuth apps, at
 * workspace or instance level, managed in the console. The routes are in
 * `./http/`. For the features that follow:
 *
 * - mailbox connection (T-023) answers `PROVIDER_APP_REDIRECT_PATH`, reads
 *   an app with `findApp` and its client secret from the vault entry
 *   `secretNameOf(id)`, and counts its mailboxes with
 *   `providerAppMailboxes.define(...)`;
 * - the mailbox coordinator (T-022) reports refresh failures with
 *   `recordRefreshFailure` and `invalid_client` with `markProviderAppBroken`.
 */
export { PROVIDER_APP_ERRORS } from "./errors.ts";
export {
  BROKEN_MARK_HANDLER,
  markProviderAppBroken,
  PROVIDER_APP_BROKEN,
  recordRefreshFailure,
  type BrokenReport,
} from "./failures.ts";
export { HEALTH_STATUSES, healthStatus, isUsable, type HealthStatus } from "./health.ts";
export { PROVIDER_APP_ADDED } from "./add.ts";
export {
  PROVIDER_APP_REDIRECT_PATH,
  providerAppRoutes,
  redirectUriOf,
  setProviderAppsClock,
} from "./http/index.ts";
export { secretNameOf, type Account, type ProviderAppFields } from "./model.ts";
export { accountOfRow, findApp, type ProviderAppRow } from "./store.ts";
export {
  createMailboxCounters,
  providerAppMailboxes,
  type MailboxCounter,
  type MailboxCounters,
} from "./usage.ts";
