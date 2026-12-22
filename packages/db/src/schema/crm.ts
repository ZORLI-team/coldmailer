/**
 * No longer written: the CRM sync was removed (CR-147), and migrations are
 * append-only, so the table and its rows stay.
 *
 * What the workspace's CRMs hold for its companies (CR-139): the CRM's own
 * id of the company and of the deal synced for it, kept after the first
 * sync. A CRM's search can lag behind a record it just created, so a later
 * sync uses these ids instead of searching and creating the company again.
 */
import { sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { scopeColumns } from "./columns.ts";

export const crmRecords = sqliteTable(
  "crm_records",
  {
    ...scopeColumns(),
    /** The CRM, such as `hubspot`. */
    provider: text("provider").notNull(),
    /** The `co_` id of our company. */
    companyId: text("company_id").notNull(),
    /** The CRM's id of the company. */
    remoteCompanyId: text("remote_company_id").notNull(),
    /** The CRM's id of the deal synced for it, or null. */
    remoteDealId: text("remote_deal_id"),
  },
  (table) => [
    uniqueIndex("crm_records_workspace_provider_company").on(
      table.workspaceId,
      table.provider,
      table.companyId,
    ),
  ],
);
