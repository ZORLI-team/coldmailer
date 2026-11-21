/**
 * How often an SMTP and IMAP mailbox is read (docs/REFERENCE.md, Mailbox
 * sync): IMAP has no push here, so the inbox and Sent folder are polled
 * above the last seen UID every IMAP_POLL_SECONDS (AC-F020-2); the
 * catch-up every CATCHUP_SYNC_MINUTES is the same read. The mailbox's
 * coordinator schedules its reads from this plan (T-031).
 */
import { IMAP_POLL_SECONDS } from "@ce/core/constants";

export interface ImapSyncPlan {
  readonly mode: "poll";
  /** Read above the stored UIDs this often. */
  readonly readEverySeconds: number;
}

export function imapSyncPlan(): ImapSyncPlan {
  return { mode: "poll", readEverySeconds: IMAP_POLL_SECONDS };
}
