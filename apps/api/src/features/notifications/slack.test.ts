// T-038: the workspace's optional Slack incoming webhook (AC-F031-3): saved
// in the vault from settings, posted to on an interested reply in a shared
// mailbox. A fake webhook stands in for Slack.
import { FAKE_SLACK_WEBHOOK } from "@ce/adapters/integrations/slack/fixtures";
import { newId, type Id } from "@ce/core/ids";
import { vaultEntries } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  database,
  eventOf,
  handle,
  sentEvents,
  teamWithMailboxes,
  threadIn,
  useNotifications,
  type FakeUser,
} from "./fixtures/notifications.ts";
import { interestedNotifier } from "./handlers.ts";

const harness = useNotifications();
const { api, slack } = harness;

type Setup = Awaited<ReturnType<typeof teamWithMailboxes>>;

async function saveWebhook(setup: Setup, user: FakeUser, url = FAKE_SLACK_WEBHOOK) {
  return await setup.as(user, "/v1/notifications/slack", {
    method: "PUT",
    body: JSON.stringify({ url }),
  });
}

function interested(workspaceId: Id<"ws">, mailboxId: Id<"mbx">, threadId: Id<"thr">) {
  return eventOf("triage.completed", workspaceId, "message:x", {
    messageId: newId("msg"),
    threadId,
    mailboxId,
    contactId: null,
    companyId: null,
    intent: "interested",
    confidence: 0.9,
    source: "model",
    actions: ["stop_company", "notify_owner"],
    reply: "full",
    resumeOn: null,
    followUpOn: null,
  });
}

async function slackEvents(workspaceId: Id<"ws">) {
  return (await sentEvents(workspaceId))
    .map((row) => row.payload)
    .filter((payload) => payload["channel"] === "slack");
}

describe("the Slack incoming webhook", () => {
  it("AC-F031-3 an admin saves the webhook in the vault; it is only ever answered masked", async () => {
    const setup = await teamWithMailboxes(api);
    const off = await setup.as(setup.seeded.owner, "/v1/notifications/slack");
    expect(await off.json()).toEqual({ enabled: false, masked: null });

    const saved = await saveWebhook(setup, setup.seeded.owner);
    expect(saved.status).toBe(200);
    const state: unknown = await saved.json();
    expect(state).toMatchObject({ enabled: true });
    expect(JSON.stringify(state)).not.toContain("fakeSecret");
    const read = await setup.as(setup.seeded.owner, "/v1/notifications/slack");
    expect(await read.json()).toEqual(state);
    // Again replaces it.
    expect((await saveWebhook(setup, setup.admin)).status).toBe(200);

    const stored = await database().forWorkspace(setup.workspaceId).select(vaultEntries);
    expect(stored.map((row) => row.name)).toEqual(["notifications.slack_webhook_url"]);
    expect(JSON.stringify(stored)).not.toContain("fakeSecret");

    const removed = await setup.as(setup.admin, "/v1/notifications/slack", { method: "DELETE" });
    expect(await removed.json()).toEqual({ enabled: false, masked: null });
    expect(await database().forWorkspace(setup.workspaceId).select(vaultEntries)).toEqual([]);
  });

  it("CL-SEC-01 CL-SEC-06 only settings.update may save it, and only a Slack webhook URL", async () => {
    const setup = await teamWithMailboxes(api);
    expect((await saveWebhook(setup, setup.member)).status).toBe(403);
    expect(
      (await saveWebhook(setup, setup.seeded.owner, "https://evil.example/services/T1/B2/c"))
        .status,
    ).toBe(400);
    expect(
      (await setup.as(setup.member, "/v1/notifications/slack", { method: "DELETE" })).status,
    ).toBe(403);
    expect(await database().forWorkspace(setup.workspaceId).select(vaultEntries)).toEqual([]);
  });

  it("AC-F031-3 an interested reply in a shared mailbox is posted to the webhook; a private one is not", async () => {
    const setup = await teamWithMailboxes(api, ["shared", "personal"]);
    const [shared, personal] = setup.boxes;
    if (shared === undefined || personal === undefined) throw new Error("no mailboxes");
    const handler = interestedNotifier(harness.deps);
    const sharedThread = await threadIn(setup.workspaceId, shared.id, "Re: <!channel> pricing");
    // No webhook saved yet: Slack is off.
    await handle(handler, interested(setup.workspaceId, shared.id, sharedThread));
    expect(slack.posts).toEqual([]);

    await saveWebhook(setup, setup.seeded.owner);
    slack.posts.length = 0;
    await handle(handler, interested(setup.workspaceId, shared.id, sharedThread));
    const privateThread = await threadIn(setup.workspaceId, personal.id, "Private deal");
    await handle(handler, interested(setup.workspaceId, personal.id, privateThread));

    expect(slack.posts).toEqual([
      `*A prospect is interested*\nReply to "Re: &lt;!channel&gt; pricing" in ${shared.address}.`,
    ]);
    expect(await slackEvents(setup.workspaceId)).toEqual([
      {
        notification: "reply_interested",
        channel: "slack",
        recipientId: null,
        sent: true,
        email: false,
        push: false,
        reason: null,
      },
    ]);
  });

  it("AC-F031-3 a webhook Slack refuses is recorded as not sent; Slack being busy retries, and posts once", async () => {
    const setup = await teamWithMailboxes(api, ["shared"]);
    const [shared] = setup.boxes;
    if (shared === undefined) throw new Error("no mailbox");
    await saveWebhook(setup, setup.seeded.owner);
    slack.posts.length = 0;
    const handler = interestedNotifier(harness.deps);

    slack.answers.push({ status: 410, body: "channel_is_archived" });
    const thread = await threadIn(setup.workspaceId, shared.id);
    await handle(handler, interested(setup.workspaceId, shared.id, thread));
    expect(await slackEvents(setup.workspaceId)).toEqual([
      expect.objectContaining({ sent: false, reason: "channel_is_archived" }),
    ]);

    slack.answers.push({ status: 503, body: "" });
    const busy = interested(setup.workspaceId, shared.id, thread);
    expect(await handle(handler, busy)).toMatchObject({ kind: "retry" });
    expect(await handle(handler, busy, 2)).toEqual({ kind: "processed" });
    expect(slack.posts).toHaveLength(1);
    const owner = api.fake.state.notifications.filter((n) => n.event === "reply_interested");
    expect(owner.filter((n) => n.data?.["link"] === `/inbox?thread=${thread}`)).toHaveLength(2);
  });
});
