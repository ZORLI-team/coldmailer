/**
 * How often a Gmail mailbox is read (D-009, docs/REFERENCE.md, Mailbox
 * sync): by default its history is polled from the stored position every
 * GMAIL_POLL_SECONDS (AC-F019-2). When its provider app has a Pub/Sub topic,
 * Gmail pushes instead: the watch is renewed every GMAIL_WATCH_RENEW_HOURS
 * and the history is still read every CATCHUP_SYNC_MINUTES, in case a push
 * is lost. The mailbox's coordinator schedules its reads from this plan.
 */
import {
  CATCHUP_SYNC_MINUTES,
  GMAIL_POLL_SECONDS,
  GMAIL_WATCH_RENEW_HOURS,
} from "@ce/core/constants";
import { SECONDS_PER_HOUR, SECONDS_PER_MINUTE } from "@ce/core/time";
import type { GmailConfig } from "./manifest.ts";

export interface GmailSyncPlan {
  readonly mode: "poll" | "push";
  /** Read the history from the stored position this often. */
  readonly readEverySeconds: number;
  /** Renew the Gmail watch this often; null when polling. */
  readonly renewWatchEverySeconds: number | null;
}

export function gmailSyncPlan(config: GmailConfig): GmailSyncPlan {
  if (config.pushTopic === null)
    return { mode: "poll", readEverySeconds: GMAIL_POLL_SECONDS, renewWatchEverySeconds: null };
  return {
    mode: "push",
    readEverySeconds: CATCHUP_SYNC_MINUTES * SECONDS_PER_MINUTE,
    renewWatchEverySeconds: GMAIL_WATCH_RENEW_HOURS * SECONDS_PER_HOUR,
  };
}
