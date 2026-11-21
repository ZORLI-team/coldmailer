/**
 * The ZeroBounce adapter's manifest (D-013): a `verifier` adapter that asks
 * ZeroBounce's validate API about one address with the workspace's own
 * ZeroBounce key. Off until a workspace saves a key and turns it on; it
 * takes no settings and asks for no OAuth scope. It never sends mail.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** The workspace vault entry that holds the ZeroBounce key. */
export const ZEROBOUNCE_API_KEY_SECRET = "verifier.zerobounce_api_key";
/** ZeroBounce's validate endpoint. */
export const ZEROBOUNCE_VALIDATE_URL = "https://api.zerobounce.net/v2/validate";

export const zeroBounceConfigSchema = z.strictObject({});
export type ZeroBounceConfig = z.infer<typeof zeroBounceConfigSchema>;

const manifest: AdapterManifest<"verifier", ZeroBounceConfig> = {
  id: "zerobounce",
  kind: "verifier",
  provider: "zerobounce",
  name: "ZeroBounce",
  configSchema: zeroBounceConfigSchema,
  secrets: [ZEROBOUNCE_API_KEY_SECRET],
  scopes: [],
  allowedFor: ["verifying"],
};
export const zeroBounceManifest = Object.freeze(manifest);
