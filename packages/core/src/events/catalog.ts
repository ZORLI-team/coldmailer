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
