/**
 * Suppression and unsubscribe (F-023): the account-wide do-not-contact list
 * (hashes only), RFC 8058 unsubscribe headers with signed `/u/{token}`
 * links, and what those links do. The routes are in
 * `src/http/routes/unsubscribe/`. For the features that follow:
 *
 * - the send interface (T-030) adds `unsubscribeHeaders` to every cold
 *   email and asks `assertNotSuppressed` before every send, as the
 *   sequence engine (T-039) does before each step;
 * - the sequence engine (T-039) stops every enrolment of the address, in
 *   every workspace, on `contact.suppressed`;
 * - triage (T-033) recognises a reply to the mailto form
 *   (`isMailtoUnsubscribe`) and calls `suppressAddress` with source `reply`;
 *   bounces (T-031) and deleting a person (T-065) call it with their reason;
 * - imports (T-047) skip addresses `isSuppressed` answers true for.
 */
export { addressHashOf, addressHashSchema, normalizeAddress, type AddressHash } from "./address.ts";
export { suppressedAmong } from "./among.ts";
export { assertNotSuppressed, isSuppressed, suppressionOf, type SuppressionRow } from "./check.ts";
export { SUPPRESSION_ERRORS } from "./errors.ts";
export {
  isMailtoUnsubscribe,
  mailtoUnsubscribeOf,
  ONE_CLICK_POST,
  unsubscribeHeaders,
  unsubscribeLink,
  unsubscribeMailto,
  unsubscribeUrl,
  UNSUBSCRIBE_MAILTO_SUBJECT,
  UNSUBSCRIBE_PATH,
  type UnsubscribeHeaderRequest,
  type UnsubscribeHeaders,
} from "./headers.ts";
export {
  suppress,
  suppressAddress,
  type SuppressContext,
  type SuppressOutcome,
  type SuppressRequest,
  type UnsubscribeSource,
} from "./suppress.ts";
export { createUnsubscribeToken, readUnsubscribeToken, type UnsubscribeToken } from "./token.ts";
export {
  isUnsubscribeToken,
  setUnsubscribeClock,
  unsubscribe,
  unsubscribeNow,
  type UnsubscribeContext,
  type UnsubscribeOutcome,
} from "./unsubscribe.ts";
