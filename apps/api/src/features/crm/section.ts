/**
 * The workspace's `crm` settings section (AC-F048-4; D-013): which outside
 * CRMs it turned on, and the pipeline and stage new HubSpot deals start in.
 * Every CRM is off by default; one is used only when it is listed here and
 * the workspace's own key for it is in the vault. Changed through the
 * settings API (`PUT /v1/settings/crm`, `settings.update`); registered in
 * `src/http/routes/index.ts`.
 */
import { z } from "zod";
import { defineSettingsSection } from "../../platform/settings/index.ts";

/** The CRMs this server can sync with (adapters of the `crm` kind). */
export const CRM_PROVIDERS = ["hubspot"] as const;
export type CrmProvider = (typeof CRM_PROVIDERS)[number];

/** Names HubSpot gives pipelines and stages: letters, digits and a few marks. */
const HUBSPOT_ID = z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/);

export const crmSection = defineSettingsSection({
  key: "crm",
  scope: "workspace",
  description:
    "Outside CRMs that get the company, contact and a deal of each interested reply, and whose do-not-contact domains can be imported, each with the workspace's own key. All are off until listed here.",
  schema: z.strictObject({
    enabled: z.array(z.enum(CRM_PROVIDERS)),
    hubspot: z
      .strictObject({ pipeline: HUBSPOT_ID, dealStage: HUBSPOT_ID })
      .default({ pipeline: "default", dealStage: "appointmentscheduled" }),
  }),
  defaults: { enabled: [], hubspot: { pipeline: "default", dealStage: "appointmentscheduled" } },
});
