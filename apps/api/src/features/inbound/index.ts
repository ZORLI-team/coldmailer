/**
 * Inbound sync and threading (F-025): every mailbox is read through its
 * coordinator (catch-up, polls, pushes), only outreach mail is kept, raw
 * copies go to R2, messages are matched to threads by In-Reply-To and
 * References, the provider's thread, then sender and subject, and delivery
 * reports suppress bounced addresses and count against the mailbox's bounce
 * rate. For the features that follow:
 *
 * - triage (T-033) handles `message.stored` (`bounce` says a delivery
 *   report, which never reaches an agent);
 * - the inbox (T-034, T-037) lists `threads` and their `messages` rows, and
 *   reads `thread_participants` for who takes part;
 * - prospects and companies (T-047, T-053) add their lookups to
 *   `outreachDirectory`, so mail from a contact or a company's domain opens a
 *   thread linked to them.
 */
export { inboundSync, INBOUND_SYNC, syncDeps } from "./context.ts";
export {
  createOutreachDirectory,
  outreachDirectory,
  type DirectoryLookup,
  type KnownParty,
  type OutreachDirectory,
} from "./directory.ts";
export { readDeliveryReport, type BouncedRecipient, type DeliveryReport } from "./dsn.ts";
export { INBOUND_ERRORS } from "./errors.ts";
export {
  bounceRecorder,
  INBOUND_HANDLERS,
  pushReader,
  sentThreader,
  syncStarter,
} from "./handlers.ts";
export { parseMail, type ParsedMail } from "./parse.ts";
export { subjectKeyOf } from "./subject.ts";
export { syncMailbox, type SyncDeps, type SyncSummary } from "./sync.ts";
