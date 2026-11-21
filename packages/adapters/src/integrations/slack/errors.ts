/**
 * The failures the Slack adapter reports: a webhook Slack refuses for good
 * (removed, its channel archived, posting not allowed) is permanent, so the
 * workspace is told to enter a new one; a rate limit, a server error or no
 * answer is retried.
 */
import { defineErrorCode } from "@ce/core/errors";

export const SLACK_ERRORS = Object.freeze({
  invalidWebhook: defineErrorCode("slack.invalid_webhook", {
    kind: "permanent",
    status: 422,
    description:
      "This is not a Slack incoming webhook URL. It starts with https://hooks.slack.com/services/.",
  }),
  refused: defineErrorCode("slack.refused", {
    kind: "permanent",
    status: 502,
    description:
      "Slack refused the notice: the webhook was removed, its channel archived, or posting is not allowed. Enter a new webhook URL.",
  }),
  unavailable: defineErrorCode("slack.unavailable", {
    kind: "retryable",
    status: 503,
    description:
      "Slack could not be reached, asked us to slow down or failed. It is tried again later.",
  }),
});
