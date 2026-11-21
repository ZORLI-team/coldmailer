/**
 * How a Microsoft 365 mailbox is kept current (D-009, docs/REFERENCE.md,
 * Mailbox sync): a Graph subscription on new inbox messages wakes the sync,
 * renewed every GRAPH_SUBSCRIPTION_RENEW_HOURS and asked to live
 * GRAPH_SUBSCRIPTION_LIFETIME_HOURS (under Outlook's longest, so a late
 * renewal still finds it); the delta links are still read every
 * CATCHUP_SYNC_MINUTES in case a notification is lost.
 */
import {
  CATCHUP_SYNC_MINUTES,
  GRAPH_SUBSCRIPTION_LIFETIME_HOURS,
  GRAPH_SUBSCRIPTION_RENEW_HOURS,
} from "@ce/core/constants";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

export interface GraphSyncPlan {
  /** Read the delta links from the stored position this often. */
  readonly readEverySeconds: number;
  /** Renew the subscription this often. */
  readonly renewSubscriptionEverySeconds: number;
  /** How long a new or renewed subscription is asked to live. */
  readonly subscriptionLifetimeSeconds: number;
}

export function graphSyncPlan(): GraphSyncPlan {
  return {
    readEverySeconds: CATCHUP_SYNC_MINUTES * SECONDS_PER_MINUTE,
    renewSubscriptionEverySeconds: GRAPH_SUBSCRIPTION_RENEW_HOURS * SECONDS_PER_HOUR,
    subscriptionLifetimeSeconds: GRAPH_SUBSCRIPTION_LIFETIME_HOURS * SECONDS_PER_HOUR,
  };
}
