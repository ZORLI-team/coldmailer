/**
 * The Slack incoming webhook adapter (F-031, AC-F031-3): an optional
 * notifier, off until a workspace admin saves a webhook URL in the vault.
 * Registered in `src/registry.ts`.
 */
export { createSlackAdapter, slackText } from "./adapter.ts";
export { SLACK_ERRORS } from "./errors.ts";
export {
  SLACK_WEBHOOK_SECRET,
  slackConfigSchema,
  slackManifest,
  type SlackConfig,
} from "./manifest.ts";
export type { Notice, NotifierAdapter, NotifierAdapterContext } from "./types.ts";
export { escapeSlackText, isSlackWebhookUrl, slackWebhookUrlSchema } from "./webhook-url.ts";
