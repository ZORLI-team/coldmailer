/**
 * The optional CRM sync (F-048, T-062): the `crm` settings section, the
 * workspace's CRM keys and do-not-contact import (`/v1/crm`), and the
 * handler that syncs interested replies.
 */
export { crmAccountsOf, type CrmAccounts, type CrmAccountsSource } from "./account.ts";
export { CRM_FEATURE_ERRORS } from "./errors.ts";
export { crmRoutes } from "./http/routes.ts";
export { setCrmFetch } from "./network.ts";
export { CRM_PROVIDERS, crmSection, type CrmProvider } from "./section.ts";
export { CRM_SYNC_HANDLER, CRM_SYNCED_INTENTS, crmSyncer } from "./sync.ts";
