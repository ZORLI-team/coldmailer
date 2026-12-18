/**
 * Link and open tracking (F-046, built by T-058).
 *
 * - `tracking_controls`: a campaign's or a sequence step's tracking switches
 *   (null follows the level above: step, then campaign, then the workspace's
 *   `tracking` setting) and the links never tracked at that level. A step is
 *   named by its sequence, version and position (CR-139): a new version
 *   can move steps, so each version has its own, carried forward to the
 *   steps that stay the same when the version is saved.
 * - `tracked_links`: each rewritten link of a sent message, by its position
 *   in the message. The destination lives only here: a click token names a
 *   message and a position, never a URL, so a tracking host is never an
 *   open redirect (AC-F046-1).
 * - `tracking_events`: each open or click, with the IP address truncated
 *   before it is stored (AC-F046-3), the user agent, method and network for
 *   classification (F-047), its label once classified (T-059), and when it
 *   expires. The row's id is the id of its `tracking.*_recorded` event.
 * - `tracking_expiry` (instance-scoped, workspace_id null): one row per
 *   workspace holding tracking events, with when its oldest one expires, so
 *   the retention job finds the workspaces with events to delete.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const CONTROL_TARGETS = ["campaign", "step"] as const;
const TRACKING_KINDS = ["open", "click"] as const;
const TRACKING_LABELS = ["machine", "likely_person", "person"] as const;
export type TrackingControlTarget = (typeof CONTROL_TARGETS)[number];
export type TrackingKind = (typeof TRACKING_KINDS)[number];
export type TrackingEventLabel = (typeof TRACKING_LABELS)[number];

export const trackingControls = sqliteTable(
  "tracking_controls",
  {
    ...scopeColumns(),
    target: text("target", { enum: CONTROL_TARGETS }).notNull(),
    /** The `cmp_` campaign, or the `seq_` sequence of a step. */
    targetId: text("target_id").notNull(),
    /** The step's position in its sequence (1 is the first email); 0 for a campaign. */
    position: integer("position").notNull(),
    /** The sequence version the step belongs to; 0 for a campaign. */
    version: integer("version").notNull().default(0),
    /** Track opens (the open image); null follows the level above. */
    opens: integer("opens", { mode: "boolean" }),
    /** Track clicks (rewritten links); null follows the level above. */
    clicks: integer("clicks", { mode: "boolean" }),
    /** Links never rewritten: a URL, or a URL prefix ending in `*`. */
    untrackedLinks: text("untracked_links", { mode: "json" }).$type<string[]>().notNull(),
    /** BuildBase user id of who last changed it. */
    updatedBy: text("updated_by").notNull(),
  },
  (table) => [
    uniqueIndex("tracking_controls_workspace_target").on(
      table.workspaceId,
      table.target,
      table.targetId,
      table.version,
      table.position,
    ),
  ],
);

export const trackedLinks = sqliteTable(
  "tracked_links",
  {
    ...scopeColumns(),
    /** The `msg_` message the link was sent in. */
    messageId: text("message_id").notNull(),
    /** The link's place in the message, from 1. */
    position: integer("position").notNull(),
    /** Where a click goes: the link as written, http or https. */
    url: text("url").notNull(),
  },
  (table) => [
    uniqueIndex("tracked_links_workspace_message_position").on(
      table.workspaceId,
      table.messageId,
      table.position,
    ),
  ],
);

export const trackingEvents = sqliteTable(
  "tracking_events",
  {
    ...scopeColumns(),
    /** The `evt_` id of its `tracking.open_recorded` or `tracking.click_recorded`. */
    id: text("id").primaryKey(),
    messageId: text("message_id").notNull(),
    kind: text("kind", { enum: TRACKING_KINDS }).notNull(),
    /** The clicked link's position; null for an open. */
    linkPosition: integer("link_position"),
    /** `GET` or `HEAD`. */
    method: text("method").notNull(),
    /** The client's address truncated to IP_TRUNCATE_V4_BITS or IP_TRUNCATE_V6_BITS, as a prefix. */
    ipPrefix: text("ip_prefix"),
    userAgent: text("user_agent"),
    /** Cloudflare's country and network (AS number) of the request, when it gave them. */
    country: text("country"),
    asn: integer("asn"),
    occurredAt: integer("occurred_at").notNull(),
    /** Machine, likely a person or a person (F-047); null until classified. */
    label: text("label", { enum: TRACKING_LABELS }),
    /** Why it got its label (`TRACKING_LABEL_REASONS` of `@ce/core/tracking-signals`). */
    labelReason: text("label_reason"),
    /** The version of the signals file the label was decided with. */
    signalsVersion: integer("signals_version"),
    /** When the retention job deletes it: TRACKING_RETENTION_DAYS (the workspace's) after it. */
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    index("tracking_events_workspace_message").on(
      table.workspaceId,
      table.messageId,
      table.occurredAt,
    ),
    index("tracking_events_workspace_expires").on(table.workspaceId, table.expiresAt),
  ],
);

export const trackingExpiry = sqliteTable(
  "tracking_expiry",
  {
    ...scopeColumns(),
    /** The workspace holding tracking events. */
    eventsWorkspaceId: text("events_workspace_id").primaryKey(),
    /** When its oldest tracking event expires (or earlier). */
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("tracking_expiry_workspace_due").on(table.workspaceId, table.dueAt)],
);
