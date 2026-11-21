/**
 * The HubSpot adapter's manifest (F-048, AC-F048-4): a `crm` adapter that
 * syncs interested replies to HubSpot and reads its do-not-contact domains,
 * with the workspace's own private app token. Off until a workspace saves a
 * token and turns HubSpot on. Its settings name the pipeline and stage new
 * deals start in (HubSpot's default pipeline and its first stage unless set).
 * The scopes are those the private app must be given; it never sends mail.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** The workspace vault entry that holds the HubSpot private app token. */
export const HUBSPOT_TOKEN_SECRET = "crm.hubspot_token";
/** HubSpot's API. */
export const HUBSPOT_API_URL = "https://api.hubapi.com";

export const hubspotConfigSchema = z.strictObject({
  pipeline: z.string().min(1).default("default"),
  dealStage: z.string().min(1).default("appointmentscheduled"),
});
export type HubSpotConfig = z.infer<typeof hubspotConfigSchema>;

const manifest: AdapterManifest<"crm", HubSpotConfig> = {
  id: "hubspot",
  kind: "crm",
  provider: "hubspot",
  name: "HubSpot",
  configSchema: hubspotConfigSchema,
  secrets: [HUBSPOT_TOKEN_SECRET],
  scopes: [
    "crm.objects.companies.read",
    "crm.objects.companies.write",
    "crm.objects.contacts.read",
    "crm.objects.contacts.write",
    "crm.objects.deals.read",
    "crm.objects.deals.write",
  ],
  allowedFor: ["crm"],
};
export const hubspotManifest = Object.freeze(manifest);
