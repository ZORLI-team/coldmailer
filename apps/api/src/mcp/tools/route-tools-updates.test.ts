// CR-125: the updates an agent may now make, through the MCP endpoint as the
// granting person. Each write answers app_url and the untrusted-data note
// and is checked by the route's own permission (the plan gate in hosted mode
// is in coverage.test.ts). Pause all sending can be turned on, never off: that answers
// the screen and changes nothing. Grouped tools reach each route by its
// action. Against the fake BuildBase; fake values only, nothing is sent.
import { drafts, eq, outboxEvents } from "@ce/db";
import { describe, expect, it } from "vitest";
import { waitingDraftIn } from "../../features/approval/fixtures/team.ts";
import { database, mailboxOf } from "../../features/inbox/fixtures/inbox.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { AGENT_UNTRUSTED_DATA_NOTE } from "../../platform/buildbase/index.ts";
import { agentToken, callTool, mcpTeam } from "../fixtures/mcp.ts";
import { answered, APP, OFFER, outreachTeam, refusal } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

const PAUSE = "sending_pause";
const WORKERS_AI = {
  provider: "workers-ai",
  model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  capabilities: ["chat", "structured"],
  keySource: "platform",
};

type Json = Record<string, unknown>;

async function pauseSetting(token: string): Promise<{ version: number; value: Json }> {
  const read = await answered(api, token, "get_workspace_setting", { section: PAUSE });
  return read["setting"] as { version: number; value: Json };
}

describe("Pause all sending over MCP", () => {
  it("CR-125 an agent turns it on, answering app_url and the note; turning it off answers the screen and changes nothing", async () => {
    const t = await outreachTeam(api);
    const before = await pauseSetting(t.ownerToken);
    const on = await callTool(api, t.ownerToken, "update_workspace_setting", {
      section: PAUSE,
      body: { value: { paused: true }, version: before.version },
    });
    expect(on.isError).not.toBe(true);
    expect(on.structuredContent?.["app_url"]).toBe(`${APP}/settings`);
    expect(on.content?.at(-1)?.text).toBe(AGENT_UNTRUSTED_DATA_NOTE);
    const paused = await pauseSetting(t.ownerToken);
    expect(paused.value).toEqual({ paused: true });

    const off = await answered(api, t.ownerToken, "update_workspace_setting", {
      section: PAUSE,
      body: { value: { paused: false }, version: paused.version },
    });
    expect(off).toMatchObject({ changed: false, app_url: `${APP}/settings` });
    expect(String(off["needsPerson"])).toMatch(/restarts email: a person does this in the app/);
    expect(await pauseSetting(t.ownerToken)).toEqual(paused);
  });

  it("CR-125 other sections change as in the app, and the route's permission decides", async () => {
    const t = await outreachTeam(api);
    const window = { days: ["mon", "tue", "wed"], start: "09:00", end: "16:00" };
    const changed = await answered(api, t.ownerToken, "update_workspace_setting", {
      section: "send_window",
      body: { value: window, version: 0 },
    });
    expect(changed["setting"]).toMatchObject({ value: window });
    const refused = await callTool(api, t.memberToken, "update_workspace_setting", {
      section: PAUSE,
      body: { value: { paused: true }, version: 0 },
    });
    expect(refusal(refused).code).toBe("forbidden");
  });
});

describe("Reading a settings section over MCP", () => {
  it("CR-165 an unknown section answers the names there are, and the log says what was refused", async () => {
    const t = await outreachTeam(api);
    const refused = await callTool(api, t.ownerToken, "get_workspace_setting", {
      section: "provider_apps",
    });
    expect(refusal(refused).code).toBe("not_found");
    expect(JSON.stringify(refused.content)).toContain("send_window");
    expect(api.logs.map(({ line }) => line)).toContainEqual(
      expect.objectContaining({
        msg: "mcp call failed",
        tool: "get_workspace_setting",
        code: "setting.unknown_section",
        kind: "permanent",
        status: 404,
      }),
    );
  });
});

describe("the other new updates over MCP", () => {
  it("CR-125 choose_model saves a profile with maxTokens and removes it, by action", async () => {
    const t = await outreachTeam(api);
    const saved = await answered(api, t.ownerToken, "choose_model", {
      action: "save",
      body: { level: "workspace", scopeId: null, task: "drafting", maxTokens: 512, ...WORKERS_AI },
    });
    expect(saved["profile"]).toMatchObject({ task: "drafting", maxTokens: 512 });
    expect(saved["app_url"]).toBe(`${APP}/settings/models`);
    const removed = await answered(api, t.ownerToken, "choose_model", {
      action: "remove",
      level: "workspace",
      task: "drafting",
    });
    expect(removed["removed"]).toBe(true);
    const none = await callTool(api, t.ownerToken, "choose_model", { level: "workspace" });
    expect(refusal(none)).toMatchObject({ code: "bad_request", details: { field: "action" } });
  });

  it("CR-125 a domain comes off do-not-contact, and an offer is shared, as the person", async () => {
    const t = await outreachTeam(api);
    await answered(api, t.memberToken, "import_do_not_contact", {
      body: { csv: "copperleaf.example" },
    });
    const removed = await answered(api, t.memberToken, "remove_do_not_contact", {
      domain: "copperleaf.example",
    });
    expect(removed).toMatchObject({ removed: true, app_url: `${APP}/campaigns/do-not-contact` });
    const offer = await answered(api, t.memberToken, "create_offer", { offer: OFFER });
    const shared = await answered(api, t.memberToken, "change_item_scope", {
      type: "offer",
      id: String(offer["id"]),
      body: { scope: "shared" },
    });
    expect(JSON.stringify(shared)).toContain('"scope":"shared"');
  });

  it("AC-F049-3 CR-125 withdraw_reply_draft discards a waiting draft; nothing is sent or approved", async () => {
    const t = await mcpTeam(api);
    const mailbox = await mailboxOf(t.workspaceId, t.member, "personal");
    const { draftId } = await waitingDraftIn(t.workspaceId, mailbox.id);
    const member = await agentToken(api, t.member);
    const discarded = await answered(api, member, "withdraw_reply_draft", {
      workspaceId: t.buildBaseId,
      action: "discard",
      id: draftId,
      body: { version: 1 },
    });
    expect(discarded["app_url"]).toBe(`${APP}/inbox`);
    const repository = database().forWorkspace(t.workspaceId);
    const [row] = await repository.select(drafts, { where: eq(drafts.id, draftId) });
    expect(row?.status).toBe("discarded");
    const events = await repository.select(outboxEvents, {});
    expect(events.map((event) => event.type)).not.toContain("draft.approved");
  });

  it("CR-125 reject_angle, settle_stuck_message and manage_tracking_domain reach their routes", async () => {
    const t = await outreachTeam(api);
    const reject = await callTool(api, t.memberToken, "reject_angle", {
      action: "reject",
      contactId: "ct_01JD0000000000000000000000",
      body: { runId: "cor_01JD0000000000000000000000", reason: "wrong_person" },
    });
    expect(refusal(reject).code).toBe("not_found");
    const settle = await callTool(api, t.ownerToken, "settle_stuck_message", {
      id: "msg_01JD0000000000000000000000",
      body: { outcome: "failed" },
    });
    expect(refusal(settle).code).toBe("not_found");
    const check = await callTool(api, t.ownerToken, "manage_tracking_domain", {
      action: "check",
      id: "dom_01JD0000000000000000000000",
    });
    expect(refusal(check).code).toBe("not_found");
  });
});
