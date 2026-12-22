// The event catalog (docs/ARCHITECTURE.md): one `defineEvent("<type>", <version>, schema)` per type
// and version; strict payloads of ids, never content; a change adds the next version.
import { z } from "zod";
import { APPROVAL_EVENTS } from "./approval-catalog.ts";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";
import { EVENT_TOPICS, EVENT_TYPE_PATTERN } from "./envelope.ts";
import { INBOUND_EVENTS } from "./inbound-catalog.ts";
import { SEND_EVENTS } from "./send-catalog.ts";
import { SENDING_EVENTS } from "./sending-catalog.ts";
import { SEQUENCE_EVENTS } from "./sequence-catalog.ts";
import { SUPPRESSION_EVENTS } from "./suppression-catalog.ts";
import { DRAFTING_EVENTS } from "./drafting-catalog.ts";
import { NOTIFICATION_EVENTS } from "./notification-catalog.ts";
import { RESEARCH_EVENTS } from "./research-catalog.ts";
import { FIT_EVENTS } from "../fit/events.ts";
import { ANGLE_EVENTS } from "./angle-catalog.ts";
import { REVIEW_EVENTS } from "./review-catalog.ts";
import { CAMPAIGN_EVENTS } from "./campaign-catalog.ts";
import { TRIAGE_EVENTS } from "./triage-catalog.ts";
import { TRACKING_EVENTS } from "./tracking-catalog.ts";
import { TRACKING_SIGNAL_EVENTS } from "../tracking-signals/events.ts";
const eventType = z.string().regex(EVENT_TYPE_PATTERN);
const name = z.string().min(1);
const count = z.number().int().nonnegative();
export const EVENT_CATALOG = Object.freeze({
  // F-005 Event bus. A handler gave up on an event; the row is in `dead_letters`. Subject: the event id.
  deadLetterCreated: defineEvent(
    "dead_letter.created",
    1,
    z.strictObject({
      eventId: idSchema("evt"),
      eventType: eventType.nullable(),
      handler: name,
      errorCode: name,
      attempts: z.number().int().positive(),
    }),
  ),
  /** A dead letter was sent again with its original event id. */
  deadLetterReplayed: defineEvent(
    "dead_letter.replayed",
    1,
    z.strictObject({
      eventId: idSchema("evt"),
      handler: name,
    }),
  ),
  // F-006 Observability: dead letters unresolved past DLQ_ALERT_MINUTES, or a queue behind by
  // QUEUE_LAG_ALERT_MINUTES; `count`: dead letters or queued messages, `minutes`: the oldest's age.
  alertRaised: defineEvent(
    "alert.raised",
    1,
    z.strictObject({
      alert: z.enum(["dead_letters_unresolved", "queue_lag"]),
      topic: z.enum(EVENT_TOPICS).nullable(),
      count,
      minutes: count,
    }),
  ),
  // F-010 Console-managed settings
  /** A settings section changed; values (and secrets) stay in the audit log. */
  settingChanged: defineEvent(
    "setting.changed",
    1,
    z.strictObject({
      scope: z.enum(["instance", "workspace"]),
      section: name,
      version: z.number().int().positive(),
    }),
  ),
  // F-012 Workspace provisioning, roles and permissions
  /** A BuildBase workspace got its settings and defaults (once). */
  workspaceProvisioned: defineEvent(
    "workspace.provisioned",
    1,
    z.strictObject({ workspaceId: idSchema("ws") }),
  ),
  /** A workspace was archived; its mailboxes, sequences and research stop. */
  workspaceArchived: defineEvent(
    "workspace.archived",
    1,
    z.strictObject({ workspaceId: idSchema("ws") }),
  ),
  /** A member's BuildBase role changed. `previousRole` is null for a new member. */
  memberRoleChanged: defineEvent(
    "member.role_changed",
    1,
    z.strictObject({
      userId: idSchema("usr"),
      role: name,
      previousRole: name.nullable(),
    }),
  ),
});
/** Later versions of platform events (CL-EVENT-05), kept apart from `EVENT_CATALOG`, which lists
 * every type at its first version; consumers still handle the versions before them. */
export const EVENT_CATALOG_VERSIONS = Object.freeze({
  // F-012 (T-015): our members are BuildBase's users, which have no `usr_` id.
  /**
   * A member joined, left or changed role in a workspace. `userId` is the
   * person's BuildBase user id, as a request's caller carries it. `role` is
   * null when they left, `previousRole` when they joined (or when BuildBase
   * did not say). Subject: `member:<userId>`.
   */
  memberRoleChangedV2: defineEvent(
    "member.role_changed",
    2,
    z.strictObject({
      userId: z.string().regex(/^[0-9a-f]{24}$/),
      change: z.enum(["joined", "left", "role_changed"]),
      role: name.nullable(),
      previousRole: name.nullable(),
    }),
  ),
});
// `microsoft` stays: an event never changes meaning, and stored ones name it (CR-146).
const provider = z.enum(["google", "microsoft"]);
const mailboxProvider = z.enum(["google", "microsoft", "smtp"]);
/** Mail and send events (E3), apart from `EVENT_CATALOG`; read one with `getEvent(type, version)`. */
export const MAIL_EVENT_CATALOG = Object.freeze({
  // F-017 Provider apps
  /**
   * An admin added a provider's OAuth app. `scope` is `workspace`
   * for a workspace's own app (the event's workspace) or `instance` for an
   * app every workspace may use (no workspace). Subject: `provider_app:<id>`.
   */
  providerAppAdded: defineEvent(
    "provider_app.added",
    1,
    z.strictObject({
      providerAppId: idSchema("app"),
      provider,
      scope: z.enum(["workspace", "instance"]),
    }),
  ),
  /**
   * The provider refused the app's own credentials (`invalid_client`): every mailbox under it
   * is flagged and its admin is told (docs/REFERENCE.md, Token lifecycle). Subject: `provider_app:<id>`.
   */
  providerAppBroken: defineEvent(
    "provider_app.broken",
    1,
    z.strictObject({
      providerAppId: idSchema("app"),
      provider,
      reason: z.enum(["invalid_client"]),
    }),
  ),
  // F-021 Mailbox coordinator (docs/REFERENCE.md, Token lifecycle). Subject: `mailbox:<id>`.
  /** The coordinator refreshed the access token; `expiresAt` is the new token's expiry (ms). */
  credentialRefreshed: defineEvent(
    "credential.refreshed",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      providerAppId: idSchema("app"),
      expiresAt: z.number().int(),
      refreshTokenRotated: z.boolean(),
    }),
    { topic: "mail" },
  ),
  /**
   * A refresh failed and will be tried again: the provider was rate limited, failed or timed
   * out, refused the app (`invalid_client`), or the app is disabled or Broken, or the refresh
   * could not be attempted. `failures` is how many refreshes in a row have failed.
   */
  credentialRefreshFailed: defineEvent(
    "credential.refresh_failed",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      providerAppId: idSchema("app"),
      reason: z.enum([
        "rate_limited",
        "server_error",
        "timeout",
        "invalid_client",
        "provider_app_unusable",
        "unavailable",
      ]),
      failures: z.number().int().positive(),
    }),
    { topic: "mail" },
  ),
  /** The refresh token no longer works (`invalid_grant`, or it is gone): the owner must reconnect. */
  credentialRevoked: defineEvent(
    "credential.revoked",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      providerAppId: idSchema("app"),
      reason: z.enum(["invalid_grant", "refresh_token_missing"]),
    }),
    { topic: "mail" },
  ),
  /** A mailbox's health changed. */
  mailboxHealthChanged: defineEvent(
    "mailbox.health_changed",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      health: z.enum(["healthy", "degraded", "reconnect_needed", "stopped"]),
      previousHealth: z.enum(["healthy", "degraded", "reconnect_needed", "stopped"]),
    }),
    { topic: "mail" },
  ),
  /** Sends from the mailbox are paused (Reconnect needed; the bounce pause is T-027's). */
  mailboxPaused: defineEvent(
    "mailbox.paused",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum(["reconnect_needed", "bounce_rate"]),
    }),
    { topic: "mail" },
  ),
  /** Sends from the mailbox may go again (its owner reconnected it, or a person resumed it). */
  mailboxResumed: defineEvent(
    "mailbox.resumed",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      reason: z.enum(["reconnected", "manual"]),
    }),
    { topic: "mail" },
  ),
  // F-018 Mailbox connection (docs/REFERENCE.md, Token lifecycle). Subject: `mailbox:<id>`.
  /**
   * A mailbox was connected for the first time: through a provider app's
   * OAuth flow (`providerAppId`) or with SMTP and IMAP credentials (null).
   * `visibility` is `personal` (private to its owner) or `shared`.
   */
  mailboxConnected: defineEvent(
    "mailbox.connected",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      provider: mailboxProvider,
      providerAppId: idSchema("app").nullable(),
      visibility: z.enum(["personal", "shared"]),
    }),
    { topic: "mail" },
  ),
  // The mailbox's credentials were saved: tokens (`oauth`) or a password, at the first connect or
  // when its owner reconnects it (`reconnect`), which replaces them.
  credentialConnected: defineEvent(
    "credential.connected",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      providerAppId: idSchema("app").nullable(),
      kind: z.enum(["oauth", "password"]),
      reconnect: z.boolean(),
    }),
    { topic: "mail" },
  ),
  /**
   * The mailbox was removed: its credentials are wiped from the vault and,
   * for OAuth, revoked at the provider when it answered (`revokedAtProvider`).
   */
  credentialRemoved: defineEvent(
    "credential.removed",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      providerAppId: idSchema("app").nullable(),
      kind: z.enum(["oauth", "password"]),
      revokedAtProvider: z.boolean(),
    }),
    { topic: "mail" },
  ),
  // F-019 Gmail adapter. Subject: `mailbox:<id>`.
  /** A verified push says the mailbox changed: the sync (F-025) reads from its stored position. */
  mailNotificationReceived: defineEvent(
    "mail.notification_received",
    1,
    z.strictObject({
      mailboxId: idSchema("mbx"),
      provider,
      source: z.enum(["push"]),
    }),
    { topic: "mail" },
  ),
  ...SENDING_EVENTS,
  ...SUPPRESSION_EVENTS,
  ...SEND_EVENTS,
  ...INBOUND_EVENTS,
  ...TRIAGE_EVENTS,
  ...DRAFTING_EVENTS,
  ...APPROVAL_EVENTS,
  ...NOTIFICATION_EVENTS,
  ...SEQUENCE_EVENTS,
  ...RESEARCH_EVENTS,
  ...FIT_EVENTS,
  ...ANGLE_EVENTS,
  ...REVIEW_EVENTS,
  ...CAMPAIGN_EVENTS,
  ...TRACKING_EVENTS,
  ...TRACKING_SIGNAL_EVENTS,
});
