/**
 * Contact emails (F-039, built by T-050): every address the workspace may
 * write to a person at, where it came from and what its last check found.
 *
 * - `contact_emails`: one row per address in a workspace (lower case),
 *   naming the person (`contacts`) and company it belongs to. `source` is
 *   where it came from: seen on one of the company's saved pages
 *   (`source_detail` the page's address), made from the domain's learned
 *   pattern (`source_detail` the pattern), answered by an outside finder
 *   (`source_detail` its id; none since CR-147) or imported by a person, or named in a reply as
 *   the person to write to (`referral`, `source_detail` who named them, CR-139)
 *   (AC-F039-4). `status` is the last check's verdict: `valid`, `risky`,
 *   `invalid`, or `unchecked` when a check could not finish (the DNS
 *   resolver did not answer); `reason` names the check that decided, and
 *   `checks` holds each one's result (syntax, MX, the learned pattern,
 *   free mail, and an outside verifier's answer from before CR-147,
 *   AC-F039-2). `checked_at` is when the checks last ran; an address older
 *   than REVERIFY_EMAIL_AFTER_DAYS is checked again before it is used.
 */
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

/** What each check found for an address. */
export interface ContactEmailChecks {
  /** The address is well formed. */
  syntax: boolean;
  /** The domain's MX records: some, none (or a null MX), the lookup failed, or not asked. */
  mx: "found" | "none" | "failed" | "skipped";
  /**
   * The domain's learned pattern: the address follows it and enough known
   * addresses back it (`match`), follows it on too few (`weak`), does not
   * follow it (`mismatch`), or no pattern is known (`none`).
   */
  pattern: "match" | "weak" | "mismatch" | "none";
  /** The domain is a free or personal mail service (gmail.com and the like). */
  freeMail: boolean;
  /** An outside verifier's answer from before CR-147 removed them; null otherwise. */
  verifier: {
    provider: string;
    verdict: "valid" | "risky" | "invalid" | "unavailable";
    /** The provider's own word for it, such as `catch-all`. */
    detail: string | null;
  } | null;
}

export const contactEmails = sqliteTable(
  "contact_emails",
  {
    ...scopeColumns(),
    /** Lower case. One row per address in a workspace. */
    address: text("address").notNull(),
    /** The `ct_` id of the person, and the `co_` id of their company. */
    contactId: text("contact_id").notNull(),
    companyId: text("company_id").notNull(),
    /** The part after the `@`, lower case. */
    domain: text("domain").notNull(),
    /** `agent`: a member's agent gave it and no person has confirmed it (CR-243). */
    source: text("source", {
      enum: ["page", "pattern", "finder", "import", "agent", "referral"],
    }).notNull(),
    /** The page's address, the pattern, or the finder's id; null for an import and an agent's. */
    sourceDetail: text("source_detail"),
    /** The domain's learned pattern when it was checked (`first.last`), or null. */
    pattern: text("pattern"),
    status: text("status", { enum: ["valid", "risky", "invalid", "unchecked"] }).notNull(),
    /** The check that decided the status, such as `seen_on_page` or `no_mx`. */
    reason: text("reason").notNull(),
    checks: text("checks", { mode: "json" }).$type<ContactEmailChecks>().notNull(),
    /** When it was first found, and when its checks last ran (ms). */
    foundAt: integer("found_at").notNull(),
    checkedAt: integer("checked_at").notNull(),
    /** The research run (`cor_` id) that found or last checked it, or null. */
    runId: text("run_id"),
  },
  (table) => [
    uniqueIndex("contact_emails_workspace_address").on(table.workspaceId, table.address),
    index("contact_emails_workspace_company").on(table.workspaceId, table.companyId),
    index("contact_emails_workspace_checked").on(table.workspaceId, table.checkedAt),
    // A person's addresses, for the review queue and data rights (CR-229).
    index("contact_emails_workspace_contact").on(table.workspaceId, table.contactId),
  ],
);
