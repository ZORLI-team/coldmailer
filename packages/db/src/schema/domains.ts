/**
 * Sending domains (F-022, built by T-028): the domains a workspace sends
 * cold email from, with the last result of their MX, SPF, DKIM and DMARC
 * checks. `sending_domain_rechecks` (instance-scoped, workspace_id null)
 * says when each domain is due for its daily recheck, so the recheck job
 * finds due domains across workspaces through the scoped repository.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

// Kept unexported: every value this registry exports is a table.
const DOMAIN_STATUSES = ["pending", "passing", "failing"] as const;
export type SendingDomainStatus = (typeof DOMAIN_STATUSES)[number];

/** One record's result: what was found (public DNS data), never a secret. */
export interface StoredRecordCheck {
  status: "pass" | "missing" | "invalid" | "lookup_failed";
  /** Why it is invalid (a stable code), else null. */
  problem: string | null;
  /** The matching records found, as DNS answered them (bounded). */
  found: string[];
  /** DKIM: the selector that passed, or null. */
  selector: string | null;
  /** What to improve on a record that passes; it never stops sends (CR-168). */
  warning?: "no_reports";
  /** The name the record was found on, when it is a parent domain's (DMARC). */
  foundOn?: string;
}

/** What a public list of domains seen in spam says about the domain (CR-252). */
export interface StoredBlocklistCheck {
  list: "nordspam";
  /** `unknown`: the list did not answer, or its own test entry did not come back. */
  status: "clear" | "listed" | "unknown";
}

export interface StoredDomainChecks {
  mx: StoredRecordCheck;
  spf: StoredRecordCheck;
  dkim: StoredRecordCheck;
  dmarc: StoredRecordCheck;
  /** Absent on a check from before CR-252. It never stops sends. */
  blocklists?: StoredBlocklistCheck[];
}

export const sendingDomains = sqliteTable(
  "sending_domains",
  {
    ...scopeColumns(),
    /** A `dom_` id. */
    id: text("id").primaryKey(),
    /** The domain, lower case, without a trailing dot. */
    domain: text("domain").notNull(),
    /** The DKIM selector to check; null checks the usual selectors of the domain's mailboxes. */
    dkimSelector: text("dkim_selector"),
    /** `pending` until the first conclusive check. */
    status: text("status", { enum: DOMAIN_STATUSES }).notNull(),
    /** The last check's result per record; null before the first check. */
    checks: text("checks", { mode: "json" }).$type<StoredDomainChecks>(),
    checkedAt: integer("checked_at"),
    /** When the domain last started failing; null while passing or pending. */
    failingSince: integer("failing_since"),
    /** BuildBase user id of who added it. */
    addedBy: text("added_by").notNull(),
  },
  (table) => [
    uniqueIndex("sending_domains_workspace_domain").on(table.workspaceId, table.domain),
    index("sending_domains_workspace_status").on(table.workspaceId, table.status),
  ],
);

/** When each sending domain is next checked, kept under the instance for the recheck job. */
export const sendingDomainRechecks = sqliteTable(
  "sending_domain_rechecks",
  {
    ...scopeColumns(),
    domainId: text("domain_id").primaryKey(),
    /** The workspace the domain belongs to. */
    domainWorkspaceId: text("domain_workspace_id").notNull(),
    dueAt: integer("due_at").notNull(),
  },
  (table) => [index("sending_domain_rechecks_workspace_due").on(table.workspaceId, table.dueAt)],
);
