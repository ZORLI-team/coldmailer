/**
 * `@ce/adapters/mail/smtp-imap`: the SMTP and IMAP adapter (F-020). Its
 * manifest and factory are registered in `../../registry.ts`; the API
 * registers `smtpImapTester` with the mailbox connection's
 * `mailServerTesters`, so credentials are tested before they are saved.
 * `imapSyncPlan` says how often a mailbox is read; `MAIL_ANSWER_ERRORS`
 * names an answer too large to read.
 */
export { createSmtpImapAdapter, type SmtpImapMailboxAdapter } from "./adapter.ts";
export type { ConnectionOptions } from "./connection.ts";
export { decodeCursor, encodeCursor, type FolderPosition, type ImapCursor } from "./cursor.ts";
export { MAIL_ANSWER_ERRORS } from "./limits.ts";
export { smtpImapConfigSchema, smtpImapManifest, type SmtpImapConfig } from "./manifest.ts";
export { imapSyncPlan, type ImapSyncPlan } from "./sync-plan.ts";
export {
  checkMessage,
  smtpImapTester,
  type AddressProofOutcome,
  type AddressProofRequest,
  type Wait,
  type MailServerTestOutcome,
  type MailServerTestRequest,
  type SmtpImapTester,
} from "./tester.ts";
