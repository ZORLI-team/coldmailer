/**
 * Posts a notice to a Slack incoming webhook: `POST <webhook>` with
 * `{ "text": ... }` in Slack's mrkdwn, the title in bold and the link as
 * `<url|Open in <the brand's name>>`. Slack answers `200 ok`; a 400, 403, 404 or 410
 * (`invalid_payload`, `action_prohibited`, `no_service`,
 * `channel_is_archived`, ...) means the webhook will never work, a 429 or 5xx
 * that Slack is busy. Slack's short code is kept for the event, never the URL.
 */
import { BRAND } from "@ce/brand";
import { AppError } from "@ce/core/errors";
import { z } from "zod";
import { SLACK_ERRORS } from "./errors.ts";
import type { SlackConfig } from "./manifest.ts";
import type { Notice, NotifierAdapter, NotifierAdapterContext } from "./types.ts";
import { escapeSlackText, isSlackWebhookUrl } from "./webhook-url.ts";

const STATUS_TOO_MANY = 429;
const STATUS_SERVER_ERROR = 500;
/** Slack's error answers are short snake_case codes. */
const slackCode = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{0,63}$/);

/** The notice as Slack mrkdwn; every part is escaped, and the link only when it is https. */
export function slackText(notice: Notice): string {
  const lines = [`*${escapeSlackText(notice.title)}*`, escapeSlackText(notice.text)];
  if (notice.link !== null && notice.link.startsWith("https://"))
    lines.push(`<${escapeSlackText(notice.link)}|Open in ${escapeSlackText(BRAND.name)}>`);
  return lines.join("\n");
}

async function codeOf(response: Response): Promise<string | null> {
  const parsed = slackCode.safeParse(await response.text().catch(() => ""));
  return parsed.success ? parsed.data : null;
}

export function createSlackAdapter(context: NotifierAdapterContext<SlackConfig>): NotifierAdapter {
  const { destination, fetch: send } = context;
  if (!isSlackWebhookUrl(destination)) throw new AppError(SLACK_ERRORS.invalidWebhook);
  return Object.freeze({
    async post(notice: Notice) {
      let response: Response;
      try {
        response = await send(destination, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: slackText(notice) }),
          redirect: "manual",
        });
      } catch (error) {
        throw new AppError(SLACK_ERRORS.unavailable, { cause: error });
      }
      if (response.ok) return;
      const code = await codeOf(response);
      const details = { status: response.status, ...(code === null ? {} : { reason: code }) };
      if (response.status === STATUS_TOO_MANY || response.status >= STATUS_SERVER_ERROR)
        throw new AppError(SLACK_ERRORS.unavailable, { details });
      throw new AppError(SLACK_ERRORS.refused, { details });
    },
  } satisfies NotifierAdapter);
}
