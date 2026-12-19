/** Request and answer schemas of `/v1/notifications` (F-031). */
import { isSlackWebhookUrl } from "@ce/adapters/integrations/slack";
import { z } from "@hono/zod-openapi";
import { SLACK_WEBHOOK_URL_MAX_CHARACTERS } from "@ce/core/constants";

export const slackWebhookSchema = z
  .strictObject({
    url: z
      .string()
      .trim()
      .max(SLACK_WEBHOOK_URL_MAX_CHARACTERS)
      .refine(isSlackWebhookUrl, "not a Slack incoming webhook URL")
      .openapi({
        description:
          "The incoming webhook URL Slack gave for a channel: https://hooks.slack.com/services/...",
      }),
  })
  .openapi("SlackWebhook");

export const slackStateSchema = z
  .object({
    /** True while a webhook is saved: interested replies in shared mailboxes are posted to it. */
    enabled: z.boolean(),
    /** The saved webhook, masked; null when none is saved. */
    masked: z.string().nullable(),
  })
  .openapi("SlackNotifications", {
    description:
      "The workspace's Slack incoming webhook (off until one is saved). The URL is kept in the vault and only ever answered masked.",
  });
export type SlackState = z.infer<typeof slackStateSchema>;
