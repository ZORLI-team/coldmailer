/**
 * The Hunter adapter's manifest (D-013): a `finder` adapter that asks
 * Hunter's Email Finder for one person's address with the workspace's own
 * Hunter key. Off until a workspace saves a key and turns it on; it takes
 * no settings and asks for no OAuth scope. It never sends mail.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** The workspace vault entry that holds the Hunter key. */
export const HUNTER_API_KEY_SECRET = "finder.hunter_api_key";
/** Hunter's Email Finder endpoint. */
export const HUNTER_FINDER_URL = "https://api.hunter.io/v2/email-finder";

export const hunterConfigSchema = z.strictObject({});
export type HunterConfig = z.infer<typeof hunterConfigSchema>;

const manifest: AdapterManifest<"finder", HunterConfig> = {
  id: "hunter",
  kind: "finder",
  provider: "hunter",
  name: "Hunter",
  configSchema: hunterConfigSchema,
  secrets: [HUNTER_API_KEY_SECRET],
  scopes: [],
  allowedFor: ["finding"],
};
export const hunterManifest = Object.freeze(manifest);
