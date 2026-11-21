/**
 * A Slack incoming webhook URL (https://api.slack.com/messaging/webhooks):
 * `https://hooks.slack.com/services/<team>/<bot>/<secret>`. Only Slack's own
 * hosts are accepted, so a saved URL can never make the API call anywhere
 * else (AGENTS.md, allowed outside services). The URL is a secret: it is kept
 * in the vault and never logged.
 */
import { z } from "zod";

const SLACK_WEBHOOK_HOSTS: readonly string[] = ["hooks.slack.com", "hooks.slack-gov.com"];
const SERVICES_PATH = /^\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export function isSlackWebhookUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.port === "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    SLACK_WEBHOOK_HOSTS.includes(url.hostname) &&
    SERVICES_PATH.test(url.pathname)
  );
}

export const slackWebhookUrlSchema = z
  .string()
  .trim()
  .refine(isSlackWebhookUrl, "not a Slack incoming webhook URL");

/**
 * Slack's mrkdwn treats `&`, `<` and `>` as control characters (links and
 * mentions such as `<!channel>`); text a prospect wrote is escaped so it can
 * only ever be shown, never ping a channel or hide a link.
 */
export function escapeSlackText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
