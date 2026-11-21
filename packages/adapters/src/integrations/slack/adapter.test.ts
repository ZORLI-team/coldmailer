// T-038: the Slack incoming webhook adapter (AC-F031-3), against a fake webhook.
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { createSlackAdapter, slackText } from "./adapter.ts";
import { createFakeSlack, FAKE_SLACK_WEBHOOK } from "./fixtures/fake-slack.ts";
import { SLACK_WEBHOOK_SECRET, slackManifest } from "./manifest.ts";
import { escapeSlackText, isSlackWebhookUrl, slackWebhookUrlSchema } from "./webhook-url.ts";

const notice = { title: "Interested reply", text: "Re: Invoices", link: null };

async function codeOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
  } catch (error) {
    return error instanceof AppError ? error.code : "not an AppError";
  }
  return null;
}

describe("the Slack incoming webhook adapter", () => {
  it("AC-F031-3 posts a notice as mrkdwn text to the webhook, and nothing else", async () => {
    const slack = createFakeSlack();
    const adapter = adapterRegistry.create("notifier", "slack-webhook", {
      config: {},
      destination: slack.url,
      fetch: slack.fetch,
    });
    await adapter.post({ ...notice, link: "https://app.example/inbox?thread=thr_1" });
    expect(slack.requested).toEqual([FAKE_SLACK_WEBHOOK]);
    expect(slack.posts).toEqual([
      "*Interested reply*\nRe: Invoices\n<https://app.example/inbox?thread=thr_1|Open in coldmailer>",
    ]);
  });

  it("AC-F031-3 is a notices-only notifier that reads its webhook from the vault entry", () => {
    expect(adapterRegistry.find("slack-webhook")).toMatchObject({
      kind: "notifier",
      provider: "slack",
      secrets: [SLACK_WEBHOOK_SECRET],
      scopes: [],
      allowedFor: ["notices"],
    });
    expect(slackManifest.allowedFor).not.toContain("cold");
  });

  it("CL-SEC-04 escapes what a prospect wrote, so it cannot mention a channel or hide a link", () => {
    const text = slackText({
      title: "Interested <!channel>",
      text: "Re: <https://evil.example|Invoices> & more",
      link: "javascript:alert(1)",
    });
    expect(text).toBe(
      "*Interested &lt;!channel&gt;*\nRe: &lt;https://evil.example|Invoices&gt; &amp; more",
    );
    expect(escapeSlackText("a<b>&c")).toBe("a&lt;b&gt;&amp;c");
  });

  it("CL-SEC-06 accepts only Slack's own webhook hosts over https", () => {
    expect(isSlackWebhookUrl(FAKE_SLACK_WEBHOOK)).toBe(true);
    expect(isSlackWebhookUrl("https://hooks.slack-gov.com/services/T1/B2/abc")).toBe(true);
    for (const url of [
      "http://hooks.slack.com/services/T1/B2/abc",
      "https://hooks.slack.com.evil.example/services/T1/B2/abc",
      "https://evil.example/services/T1/B2/abc",
      "https://hooks.slack.com/workflows/T1/B2/abc",
      "https://hooks.slack.com:8443/services/T1/B2/abc",
      "https://user@hooks.slack.com/services/T1/B2/abc",
      "https://hooks.slack.com/services/T1/B2/abc?x=1",
      "not a url",
    ])
      expect(isSlackWebhookUrl(url)).toBe(false);
    expect(slackWebhookUrlSchema.safeParse(` ${FAKE_SLACK_WEBHOOK} `).data).toBe(
      FAKE_SLACK_WEBHOOK,
    );
    expect(() =>
      createSlackAdapter({ config: {}, destination: "https://evil.example/x", fetch }),
    ).toThrow(AppError);
  });

  it("AC-F031-3 a webhook Slack refuses is permanent; a rate limit, a 5xx or no answer is retried", async () => {
    const slack = createFakeSlack();
    const adapter = createSlackAdapter({ config: {}, destination: slack.url, fetch: slack.fetch });
    slack.answers.push(
      { status: 410, body: "channel_is_archived" },
      { status: 404, body: "<html>not a code</html>" },
      { status: 429, body: "rate_limited" },
      { status: 500, body: "" },
    );
    expect(await codeOf(() => adapter.post(notice))).toBe("slack.refused");
    expect(await codeOf(() => adapter.post(notice))).toBe("slack.refused");
    expect(await codeOf(() => adapter.post(notice))).toBe("slack.unavailable");
    expect(await codeOf(() => adapter.post(notice))).toBe("slack.unavailable");
    slack.failing = true;
    expect(await codeOf(() => adapter.post(notice))).toBe("slack.unavailable");
    expect(slack.posts).toEqual([]);
    slack.failing = false;
    slack.answers.push({ status: 410, body: "channel_is_archived" });
    const refused = await adapter.post(notice).then(
      () => null,
      (error: unknown) => error,
    );
    expect(refused instanceof AppError ? refused.details : null).toEqual({
      status: 410,
      reason: "channel_is_archived",
    });
  });
});
