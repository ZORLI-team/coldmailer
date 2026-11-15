/**
 * The event catalog (docs/ARCHITECTURE.md, extension points): one
 * `defineEvent("<type>", <version>, schema)` per event type and version.
 * Payloads are strict objects of ids and small facts, never content. To change
 * a payload, add the next version below the current one and keep the old one.
 */
import { z } from "zod";
import { idSchema } from "../ids/index.ts";
import { defineEvent } from "./define.ts";
import { EVENT_TOPICS, EVENT_TYPE_PATTERN } from "./envelope.ts";

const eventType = z.string().regex(EVENT_TYPE_PATTERN);
const name = z.string().min(1);
const count = z.number().int().nonnegative();

export const EVENT_CATALOG = Object.freeze({
  // F-005 Event bus
  /** A handler gave up on an event; the row is in `dead_letters`. Subject: the event id. */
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

  // F-006 Observability
  /**
   * Dead letters stayed unresolved past DLQ_ALERT_MINUTES, or a queue fell
   * QUEUE_LAG_ALERT_MINUTES behind. `count` is the dead letters or queued
   * messages; `minutes` is the age of the oldest; `topic` names the queue.
   */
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

/**
 * Later versions of platform events (CL-EVENT-05). They are kept apart from
 * `EVENT_CATALOG`, which lists every type at its first version; consumers
 * still handle the versions before them.
 */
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

const provider = z.enum(["google", "microsoft"]);

/**
 * Mailbox and sending events (E3, from F-017), kept apart from the platform
 * events in `EVENT_CATALOG`, whose list is fixed by its own test. Importing
 * `@ce/core/events` registers them; read one with `getEvent(type, version)`.
 */
export const MAIL_EVENT_CATALOG = Object.freeze({
  // F-017 Provider apps
  /**
   * An admin added a Google or Microsoft OAuth app. `scope` is `workspace`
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
   * The provider refused the app's own credentials (`invalid_client`): every
   * mailbox under it is flagged and its admin is told (docs/REFERENCE.md,
   * Token lifecycle). Subject: `provider_app:<id>`.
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
});
