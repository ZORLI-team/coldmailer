// T-064: the mode an instance admin sets, and the MCP write tools gated by
// the plan (AC-F050-3, AC-F050-4): with the instance's `billing` section at
// its default (self-host) or set to hosted in D1, no code changed; the
// workspace's BuildBase id from its provisioning record, the fake BuildBase
// deciding plans and keys. Fake values only.
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { waitingDraftIn } from "../../features/approval/fixtures/team.ts";
import { mailboxOf } from "../../features/inbox/fixtures/inbox.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { agentToken, callTool, mcpTeam } from "../../mcp/fixtures/mcp.ts";
import {
  createSettings,
  INSTANCE_ACCOUNT,
  kvSettingsCache,
  settingsCacheKey,
} from "../settings/index.ts";
import { useHostedBilling } from "./fixtures/hosted.ts";
import { billingSection, BILLING_SECTION_KEY, type BillingMode } from "./mode.ts";
import { workerBilling } from "./worker.ts";

const api = useWebhooksApi();
const hosted = useHostedBilling({ fake: () => api.fake, mode: "setting", mapWorkspaces: false });

function instanceSettings() {
  return createSettings({
    runtime: createEventRuntime(env),
    cache: kvSettingsCache(env.CACHE),
    logger: createLogger({ correlationId: "cor_test", sink: () => undefined }),
  }).forInstance();
}

/** Sets the instance's billing mode as an instance admin's settings change does. */
async function setMode(mode: BillingMode): Promise<void> {
  const settings = instanceSettings();
  const { version } = await settings.read(BILLING_SECTION_KEY);
  await settings.update(
    BILLING_SECTION_KEY,
    { value: { mode }, version },
    { actor: "admin", correlationId: newId("cor") },
  );
}

afterEach(async () => {
  await env.CACHE.delete(settingsCacheKey(INSTANCE_ACCOUNT, BILLING_SECTION_KEY));
});

async function errorCode(result: Awaited<ReturnType<typeof callTool>>) {
  expect(result.isError).toBe(true);
  return await Promise.resolve(result.structuredContent?.["error"]);
}

describe("the billing mode", () => {
  it("AC-F050-4 an instance is self-hosted, billing off, until an instance admin sets hosted; no code changes", async () => {
    hosted();
    expect(await instanceSettings().value(billingSection)).toEqual({ mode: "self_host" });
    expect(await workerBilling().mode()).toBe("self_host");
    await setMode("hosted");
    expect(await workerBilling().mode()).toBe("hosted");
    await setMode("self_host");
    expect(await workerBilling().mode()).toBe("self_host");
  });
});

describe("MCP write tools", () => {
  it("AC-F050-3 a plan without agent writes refuses write tools and keeps read tools", async () => {
    const t = hosted();
    await setMode("hosted");
    const team = await mcpTeam(api);
    t.fake.setPlan(team.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    const mailbox = await mailboxOf(team.workspaceId, team.member, "personal");
    const { draftId, threadId } = await waitingDraftIn(team.workspaceId, mailbox.id);
    const token = await agentToken(api, team.member);
    const workspaceId = team.buildBaseId;

    const read = await callTool(api, token, "get_thread_draft", { workspaceId, threadId });
    expect(read.isError).not.toBe(true);
    const write = await callTool(api, token, "queue_reply_for_approval", {
      workspaceId,
      draftId,
      version: 1,
      body: "Hi Priya,\n\nYes. Would Tuesday suit you?",
    });
    expect(await errorCode(write)).toMatchObject({
      code: "forbidden",
      details: { code: "billing.feature_not_in_plan" },
    });
  });

  it("AC-F050-3 AC-F050-4 a plan with agent writes, or a self-hosted instance, runs them", async () => {
    const t = hosted();
    const team = await mcpTeam(api);
    t.fake.setPlan(team.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    const mailbox = await mailboxOf(team.workspaceId, team.member, "personal");
    const { draftId } = await waitingDraftIn(team.workspaceId, mailbox.id);
    const token = await agentToken(api, team.member);
    const queue = (version: number) =>
      callTool(api, token, "queue_reply_for_approval", {
        workspaceId: team.buildBaseId,
        draftId,
        version,
        body: `Hi Priya,\n\nVersion ${String(version)}. Would Tuesday suit you?`,
      });
    expect((await queue(1)).isError).not.toBe(true);

    await setMode("hosted");
    t.fake.setPlan(team.buildBaseId, {
      planSlug: "growth",
      features: { mcp_writes: true },
      limits: {},
    });
    expect((await queue(2)).isError).not.toBe(true);
  });
});
