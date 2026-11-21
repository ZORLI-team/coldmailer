/**
 * The workspace's `discovery` settings section (AC-F036-3; D-013, D-024):
 * which outside discovery providers it turned on. Every provider is off by
 * default; one runs only when it is listed here and the workspace's own key
 * for it is in the vault. Changed through the settings API
 * (`PUT /v1/settings/discovery`, `settings.update`); registered in
 * `src/http/routes/index.ts`.
 */
import { z } from "zod";
import { defineSettingsSection } from "../../../platform/settings/index.ts";

/** The discovery providers this server can run (adapters of the `discovery` kind). */
export const DISCOVERY_PROVIDERS = ["exa"] as const;
export type DiscoveryProvider = (typeof DISCOVERY_PROVIDERS)[number];

export const discoverySection = defineSettingsSection({
  key: "discovery",
  scope: "workspace",
  description:
    "Outside providers that suggest companies to import, each run with the workspace's own key. All are off until listed here.",
  schema: z.strictObject({ enabled: z.array(z.enum(DISCOVERY_PROVIDERS)) }),
  defaults: { enabled: [] },
});
