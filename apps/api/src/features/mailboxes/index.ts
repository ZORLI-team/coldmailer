/**
 * Mailbox connection (F-018): Google and Microsoft mailboxes through a
 * provider app's OAuth flow (one-time state, PKCE, the issuing app recorded),
 * SMTP and IMAP mailboxes with credentials tested before saving, one
 * workspace per address, and removal. The routes are in `./http/`. For the
 * features that follow:
 *
 * - the mail adapters register their OAuth connectors (Google T-025,
 *   Microsoft T-056) with `oauthConnectors.define(...)` and the SMTP and IMAP
 *   adapter (T-026) its tester with `mailServerTesters.define(...)`;
 * - sync and send (T-025, T-026, T-030, T-031) ask `usableMailbox` first;
 * - the sequence engine (T-039) handles `credential.removed` for enrolments.
 */
export { MAILBOXES_ARCHIVED_HANDLER, mailboxesRetirer } from "./retire.ts";
export { MAILBOX_ERRORS } from "./errors.ts";
export { HEALTH_RECORDER, healthRecorder } from "./health.ts";
export { usableMailbox } from "./guard.ts";
export { mailboxRoutes, MAILBOXES_CONNECT, setMailboxesClock } from "./http/index.ts";
export { MAILBOX_STATUSES, type MailboxStatus, type MailboxView } from "./list.ts";
export { normalizeAddress, passwordNameOf, type Visibility } from "./model.ts";
export {
  authorizationUrlSchema,
  createOAuthConnectors,
  exchangeOutcomeSchema,
  oauthConnectors,
  revokeOutcomeSchema,
  type AuthorizationRequest,
  type CodeExchangeRequest,
  type ExchangeOutcome,
  type OAuthConnector,
  type OAuthConnectors,
  type RevokeOutcome,
  type RevokeRequest,
} from "./oauth/connector.ts";
export {
  createMailServerTesters,
  credentialTestOutcomeSchema,
  mailServerTesters,
  type CredentialTestOutcome,
  type CredentialTestRequest,
  type MailServer,
  type MailServerTester,
  type MailServerTesters,
} from "./smtp/tester.ts";
export { mailboxCounter, mailboxLister } from "./usage.ts";
