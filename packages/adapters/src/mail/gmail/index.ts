/**
 * `@ce/adapters/mail/gmail`: the Gmail adapter (F-019). Its manifest and
 * factory are registered in `../../registry.ts`; the API registers Google's
 * OAuth connector and token refresher (`googleOAuth`) and verifies Gmail
 * pushes with `verifyPushToken` and `parseGmailPush`. `gmailSyncPlan` says
 * how often a mailbox is read.
 */
export { createGmailAdapter, type GmailMailboxAdapter, type GmailWatch } from "./adapter.ts";
export { GMAIL_ERRORS } from "./errors.ts";
export {
  GMAIL_SCOPES,
  gmailConfigSchema,
  gmailManifest,
  PUBSUB_TOPIC,
  type GmailConfig,
} from "./manifest.ts";
export { googleOAuth, type GoogleOAuth } from "./oauth/google.ts";
export type * from "./oauth/types.ts";
export { GOOGLE_JWKS_URL } from "./push/jwks.ts";
export { parseGmailPush, type GmailPush } from "./push/message.ts";
export { verifyPushToken, type PushClaims, type PushVerification } from "./push/verify.ts";
export { gmailSyncPlan, type GmailSyncPlan } from "./sync-plan.ts";
