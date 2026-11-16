/**
 * Every policy number from docs/plan/CONSTANTS.md, in the same order and
 * sections. `constants.test.ts` fails if a name, value, unit or scope differs.
 */
import { policy } from "./define.ts";

export const POLICY_CONSTANTS = Object.freeze({
  // Sending
  DAILY_CAP_WARMED: policy(30, "emails/day", "workspace"),
  RAMP_START_PER_DAY: policy(5, "emails/day", "workspace"),
  RAMP_STEP_PER_DAY: policy(2, "emails/day", "workspace"),
  SEND_SPACING_MIN_SECONDS: policy(240, "seconds", "workspace"),
  SEND_SPACING_MAX_SECONDS: policy(540, "seconds", "workspace"),
  SEND_WINDOW_START: policy("08:00", "local time", "workspace"),
  SEND_WINDOW_END: policy("17:30", "local time", "workspace"),
  SEND_WINDOW_DAYS: policy(["mon", "tue", "wed", "thu", "fri"], "days", "workspace"),
  MAX_MAILBOXES_PER_DOMAIN: policy(3, "mailboxes", "instance"),
  DOMAIN_WARN_DAILY_VOLUME: policy(2000, "emails/day", "instance"),
  SENDING_DOMAINS_MAX: policy(100, "domains", "fixed"),
  DOMAIN_RECHECK_HOURS: policy(24, "hours", "fixed"),
  DOMAIN_CHECKS_PER_SWEEP: policy(3, "domains", "fixed"),
  DNS_LOOKUP_TIMEOUT_SECONDS: policy(5, "seconds", "fixed"),
  UNSUBSCRIBE_TOKEN_MAX_CHARACTERS: policy(256, "characters", "fixed"),
  BOUNCE_PAUSE_RATE: policy(0.03, "ratio", "workspace"),
  BOUNCE_PAUSE_WINDOW_DAYS: policy(7, "days", "fixed"),
  UNDO_WINDOW_SECONDS: policy(30, "seconds", "workspace"),
  FIRST_EMAIL_MAX_WORDS: policy(120, "words", "workspace"),
  FIRST_EMAIL_MAX_LINKS: policy(0, "links", "workspace"),
  SEND_RECIPIENTS_MAX: policy(20, "addresses", "fixed"),
  TEMPLATE_MAX_CHARACTERS: policy(20000, "characters", "fixed"),
  SIGNATURE_MAX_CHARACTERS: policy(2000, "characters", "fixed"),
  COOLDOWN_AFTER_SEQUENCE_DAYS: policy(90, "days", "workspace"),
  // Prospecting
  REVERIFY_EMAIL_AFTER_DAYS: policy(90, "days", "workspace"),
  RESEARCH_MAX_PAGES: policy(8, "pages", "workspace"),
  PAGE_CACHE_DAYS: policy(30, "days", "instance"),
  FIT_THRESHOLD_DEFAULT: policy(60, "score", "workspace"),
  MAX_CONTACTS_PER_COMPANY: policy(3, "contacts", "workspace"),
  CALIBRATION_SAMPLE_SIZE: policy(10, "companies", "fixed"),
  // Sync
  CATCHUP_SYNC_MINUTES: policy(15, "minutes", "fixed"),
  GMAIL_POLL_SECONDS: policy(90, "seconds", "instance"),
  IMAP_POLL_SECONDS: policy(90, "seconds", "instance"),
  GMAIL_WATCH_RENEW_HOURS: policy(24, "hours", "fixed"),
  GRAPH_SUBSCRIPTION_RENEW_HOURS: policy(48, "hours", "fixed"),
  TOKEN_REFRESH_SKEW_SECONDS: policy(300, "seconds", "fixed"),
  PROVIDER_APP_FAILURE_WINDOW_HOURS: policy(24, "hours", "fixed"),
  PROVIDER_APP_FAILURES_COUNTED_MAX: policy(1000, "failures", "fixed"),
  PROVIDER_APP_SECRET_WARN_DAYS: policy(30, "days", "fixed"),
  TOKEN_REFRESH_DEGRADED_AFTER: policy(3, "failures", "fixed"),
  SMTP_PORTS: policy([465, 587], "ports", "fixed"),
  IMAP_PORTS: policy([993], "ports", "fixed"),
  MAIL_SERVER_TIMEOUT_SECONDS: policy(30, "seconds", "fixed"),
  SYNC_READ_BATCH_MESSAGES: policy(25, "messages", "fixed"),
  SYNC_READS_PER_RUN: policy(4, "reads", "fixed"),
  RESYNC_THREADS_MAX: policy(50, "threads", "fixed"),
  // Auth
  OAUTH_STATE_TTL_SECONDS: policy(600, "seconds", "fixed"),
  SESSION_CACHE_SECONDS: policy(60, "seconds", "fixed"),
  RECENT_SIGNIN_FOR_SENSITIVE_MINUTES: policy(15, "minutes", "instance"),
  // Platform
  SETTINGS_CACHE_SECONDS: policy(60, "seconds", "fixed"),
  RESOURCES_PAGE_SIZE: policy(100, "resources", "fixed"),
  SETUP_CODE_CHARACTERS: policy(20, "characters", "fixed"),
  SETUP_CLAIM_COOKIE_SECONDS: policy(3600, "seconds", "fixed"),
  APP_ORIGINS_MAX: policy(20, "origins", "fixed"),
  PROVIDER_APPS_MAX: policy(50, "apps", "fixed"),
  MAILBOXES_MAX: policy(200, "mailboxes", "fixed"),
  // Inbox
  VISIBLE_MAILBOX_CACHE_SECONDS: policy(60, "seconds", "fixed"),
  INBOX_PAGE_SIZE: policy(50, "threads", "fixed"),
  APPROVAL_REMINDER_WORKING_HOURS: policy(4, "working hours", "workspace"),
  APPROVAL_ESCALATE_HOURS: policy(24, "hours", "workspace"),
  // Ai
  TRIAGE_CONFIDENCE_MIN: policy(0.7, "ratio", "workspace"),
  DRAFT_MAX_REGENERATIONS: policy(1, "attempts", "fixed"),
  THREAD_FULL_MESSAGES: policy(3, "messages", "fixed"),
  EVIDENCE_TOP_K: policy(5, "snippets", "fixed"),
  MEMORY_TOP_K: policy(5, "items", "fixed"),
  AI_SPEND_ALERT_RATIO: policy(0.8, "ratio", "workspace"),
  MODEL_CALL_TIMEOUT_SECONDS: policy(60, "seconds", "fixed"),
  MODEL_INVALID_OUTPUT_RETRIES: policy(1, "attempts", "fixed"),
  MODEL_SPEND_WRITE_ATTEMPTS: policy(3, "attempts", "fixed"),
  // Events
  RETRY_DELAYS_SECONDS: policy([10, 30, 120, 600, 1800, 7200], "seconds", "fixed"),
  OUTBOX_SWEEP_SECONDS: policy(60, "seconds", "fixed"),
  DLQ_ALERT_MINUTES: policy(15, "minutes", "instance"),
  QUEUE_LAG_ALERT_MINUTES: policy(10, "minutes", "instance"),
  EVENT_RETENTION_DAYS: policy(365, "days", "workspace"),
  EVENTS_PAGE_SIZE: policy(50, "rows", "fixed"),
  // Integrations
  WEBHOOK_REPLAY_WINDOW_SECONDS: policy(300, "seconds", "fixed"),
  WEBHOOK_OUT_MAX_HOURS: policy(24, "hours", "fixed"),
  // Tracking
  TRACKING_BLOCKED_COUNTRIES: policy(["FR"], "ISO country codes", "instance"),
  TRACKING_SUGGESTED_OFF_REGIONS: policy(["EU", "UK"], "regions", "instance"),
  TRACKING_RETENTION_DAYS: policy(365, "days", "workspace"),
  IP_TRUNCATE_V4_BITS: policy(24, "bits", "fixed"),
  IP_TRUNCATE_V6_BITS: policy(48, "bits", "fixed"),
  // Budgets
  API_BUNDLE_MAX_KB: policy(3072, "KB compressed", "fixed"),
  APP_INITIAL_JS_MAX_KB: policy(250, "KB gzip", "fixed"),
  INBOX_LIST_P95_MS: policy(300, "ms", "fixed"),
  FILE_MAX_LINES: policy(300, "lines", "fixed"),
} as const);

export type PolicyConstantName = keyof typeof POLICY_CONSTANTS;
