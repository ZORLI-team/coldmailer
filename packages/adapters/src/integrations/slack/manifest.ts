/**
 * The Slack adapter's manifest (docs/ARCHITECTURE.md, Adapters): a
 * `notifier` that posts notices to the channel of an incoming webhook a
 * workspace admin entered. Off until a webhook is saved; it takes no
 * settings and asks for no OAuth scope. Notices only, never mail (D-008).
 */
import { z } from "zod";
import type { AdapterManifest } from "../../registry.ts";

/** The workspace vault entry that holds the webhook URL. */
export const SLACK_WEBHOOK_SECRET = "notifications.slack_webhook_url";

export const slackConfigSchema = z.strictObject({});
export type SlackConfig = z.infer<typeof slackConfigSchema>;

const manifest: AdapterManifest<"notifier", SlackConfig> = {
  id: "slack-webhook",
  kind: "notifier",
  provider: "slack",
  name: "Slack incoming webhook",
  configSchema: slackConfigSchema,
  secrets: [SLACK_WEBHOOK_SECRET],
  scopes: [],
  allowedFor: ["notices"],
};
export const slackManifest = Object.freeze(manifest);
