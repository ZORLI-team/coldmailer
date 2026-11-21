/**
 * Tracking domains (F-045, built by T-057): a workspace's branded tracking
 * hostnames, each a Cloudflare for SaaS custom hostname on the instance's
 * zone, with the last result of its check. `tracking_hostnames`
 * (instance-scoped, workspace_id null) maps every hostname to its domain,
 * so the host router finds a request's hostname across workspaces, and
 * says when each one is due for its next check. A removed domain's
 * hostname stays (T-085) with `removed_at` set, its custom hostname id, and
 * `due_at` at the end of TRACKING_DOMAIN_REMOVED_KEEP_DAYS, so unsubscribe
 * links already sent through it keep working until then.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const TRACKING_DOMAIN_STATUSES = ["pending", "active", "paused"] as const;
export type TrackingDomainStatus = (typeof TRACKING_DOMAIN_STATUSES)[number];

export const trackingDomains = sqliteTable(
  "tracking_domains",
  {
    ...scopeColumns(),
    /** A `dom_` id. */
    id: text("id").primaryKey(),
    /** The hostname, lower case, without a trailing dot, such as `track.brightside.com`. */
    hostname: text("hostname").notNull(),
    /** Where the hostname's root path redirects: the company's website. */
    websiteUrl: text("website_url").notNull(),
    /** `pending` until first active; `paused` when a check finds it broken after that. */
    status: text("status", { enum: TRACKING_DOMAIN_STATUSES }).notNull(),
    /** Cloudflare's id of the custom hostname. */
    customHostnameId: text("custom_hostname_id").notNull(),
    /** Cloudflare's last hostname status (such as `pending`, `active`, `moved`). */
    hostnameStatus: text("hostname_status"),
    /** Cloudflare's last certificate status (such as `pending_validation`, `active`). */
    certificateStatus: text("certificate_status"),
    /** What is wrong (a stable code), else null. */
    problem: text("problem"),
    checkedAt: integer("checked_at"),
    /** When it last became active; null until then. */
    activeSince: integer("active_since"),
    /** When tracking through it was last paused; null while active or pending. */
    pausedSince: integer("paused_since"),
    /** BuildBase user id of who added it. */
    addedBy: text("added_by").notNull(),
  },
  (table) => [
    uniqueIndex("tracking_domains_workspace_hostname").on(table.workspaceId, table.hostname),
    index("tracking_domains_workspace_status").on(table.workspaceId, table.status),
  ],
);

/** Every tracking hostname of the instance, for the host router and the checks. */
export const trackingHostnames = sqliteTable(
  "tracking_hostnames",
  {
    ...scopeColumns(),
    /** The hostname; unique across the instance, as on the zone. */
    hostname: text("hostname").primaryKey(),
    domainId: text("domain_id").notNull(),
    /** The workspace the domain belongs to. */
    domainWorkspaceId: text("domain_workspace_id").notNull(),
    /** Where the hostname's root path redirects. */
    websiteUrl: text("website_url").notNull(),
    /** When the domain is next checked; for a removed one, when its hostname is let go. */
    dueAt: integer("due_at").notNull(),
    /** When the domain was removed (T-085); null while it exists. */
    removedAt: integer("removed_at"),
    /** A removed domain's Cloudflare custom hostname id, kept until it is let go; else null. */
    customHostnameId: text("custom_hostname_id"),
  },
  (table) => [
    index("tracking_hostnames_workspace_due").on(table.workspaceId, table.dueAt),
    index("tracking_hostnames_workspace_domain").on(table.workspaceId, table.domainId),
  ],
);
