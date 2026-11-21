/**
 * The HubSpot CRM adapter (F-048, AC-F048-4): optional, off until a
 * workspace saves its own private app token and turns HubSpot on. Syncs the
 * company, contact and a deal of an interested reply, and reads the
 * domains HubSpot holds as do-not-contact. Registered in `src/registry.ts`.
 */
export { contactProperties, createHubSpotAdapter, HUBSPOT_DNC_STAGES } from "./adapter.ts";
export { CRM_ERRORS, type CrmErrorCode } from "./errors.ts";
export {
  HUBSPOT_API_URL,
  HUBSPOT_TOKEN_SECRET,
  hubspotConfigSchema,
  hubspotManifest,
  type HubSpotConfig,
} from "./manifest.ts";
export type {
  CrmAdapter,
  CrmAdapterContext,
  CrmCompany,
  CrmPerson,
  CrmSyncResult,
  InterestedReply,
} from "./types.ts";
