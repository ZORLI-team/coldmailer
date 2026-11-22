/**
 * The Exa adapter's manifest (D-013): a `discovery` adapter that suggests
 * companies through Exa's search API with the workspace's own Exa key. Off
 * until a workspace saves a key and turns it on; it takes no settings and
 * asks for no OAuth scope. It never sends mail.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** The workspace vault entry that holds the Exa key. */
export const EXA_API_KEY_SECRET = "discovery.exa_api_key";
/** Exa's search endpoint. */
export const EXA_SEARCH_URL = "https://api.exa.ai/search";

export const exaConfigSchema = z.strictObject({});
export type ExaConfig = z.infer<typeof exaConfigSchema>;

const manifest: AdapterManifest<"discovery", ExaConfig> = {
  id: "exa",
  kind: "discovery",
  provider: "exa",
  name: "Exa",
  configSchema: exaConfigSchema,
  secrets: [EXA_API_KEY_SECRET],
  scopes: [],
  allowedFor: ["discovery"],
};
export const exaManifest = Object.freeze(manifest);
