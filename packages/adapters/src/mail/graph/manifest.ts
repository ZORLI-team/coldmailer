/**
 * The Microsoft 365 adapter's manifest (docs/ARCHITECTURE.md, Adapters): a
 * mailbox adapter for Microsoft mailboxes, signed in through a provider app
 * (F-017) with the scopes below, which may carry cold mail, replies and
 * notices (D-008). It has no settings of its own.
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** Read and send mail, the account's profile, and a refresh token. */
export const GRAPH_SCOPES = Object.freeze([
  "https://graph.microsoft.com/Mail.Read",
  "https://graph.microsoft.com/Mail.Send",
  "https://graph.microsoft.com/User.Read",
  "offline_access",
  "openid",
  "email",
  "profile",
]);

export const graphConfigSchema = z.strictObject({});
export type GraphConfig = z.infer<typeof graphConfigSchema>;

const manifest: AdapterManifest<"mailbox", GraphConfig> = {
  id: "graph",
  kind: "mailbox",
  provider: "microsoft",
  name: "Microsoft 365",
  configSchema: graphConfigSchema,
  /** The coordinator's token entries (T-022); the adapter reads them only through `accessToken()`. */
  secrets: ["access_token", "refresh_token"],
  scopes: GRAPH_SCOPES,
  allowedFor: ["cold", "replies", "notices"],
};
export const graphManifest = Object.freeze(manifest);
