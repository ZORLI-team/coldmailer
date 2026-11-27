// T-089 (CR-112, the owner's decisions of 2026-11-21; CR-122 adds the route
// tools): what an agent may do over MCP. No tool takes a password or other secret; no tool launches or
// resumes a campaign, approves a reviewed contact or a reply, or enrols a
// contact (a link-only tool answers the app's screen); the write tools are
// exactly the listed ones, each gated by the plan in hosted mode; and the
// app's address is found as the App Worker finds the API's. Against the fake
// BuildBase; fake values only.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { useHostedBilling } from "../../platform/billing/fixtures/hosted.ts";
import { callTool, rpc, type RpcAnswer } from "../fixtures/mcp.ts";
import { answered, outreachTeam, refusal, SEQUENCE } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";
import { appOriginOf, siblingAppOrigin } from "./links.ts";

const api = useWebhooksApi();
const hosted = useHostedBilling({ fake: () => api.fake, mapWorkspaces: false });

const WRITES = [
  "rewrite_draft",
  "queue_reply_for_approval",
  "create_reply_draft",
  "start_mailbox_connection",
  "add_domain",
  "check_domain",
  "create_offer",
  "update_offer",
  "draft_offer_from_url",
  "create_persona",
  "update_persona",
  "message_persona_builder",
  "start_persona_from_template",
  "create_sequence",
  "update_sequence",
  "start_sequence_from_template",
  "import_companies",
  "search_discovery",
  "research_companies",
  "create_campaign",
  "update_campaign",
  "pause_campaign",
  "archive_campaign",
  // CR-122: route tools whose decision is `write` (decisions-*.ts).
  "set_thread_intent",
  "save_saved_view",
  "remove_saved_view",
  "remove_domain",
  "write_domain_records",
  "add_offer_answer",
  "remove_offer_answer",
  "reset_persona_builder",
  "stop_sequence_contact",
  "move_back_company",
  "start_calibration",
  "mark_calibration_company",
  "apply_persona_proposal",
  "dismiss_persona_proposal",
  "stop_persona_research",
  "import_do_not_contact",
  "set_campaign_tracking",
  "set_step_tracking",
  "import_crm_do_not_contact",
  // CR-123 FLOW-9: archiving and restoring.
  "archive_offer",
  "restore_offer",
  "archive_persona",
  "restore_persona",
  "archive_sequence",
  "restore_sequence",
  "archive_company",
  "restore_company",
  // CR-124: a company's account memory.
  "add_account_commitment",
  "update_account_commitment",
  "remove_account_commitment",
  "add_account_note",
  "update_account_note",
  "remove_account_note",
  "add_account_relationship",
  "remove_account_relationship",
];

interface ListedTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: Record<string, boolean>;
}

/** Every property name anywhere in a JSON schema. */
function propertyNames(schema: unknown): string[] {
  if (Array.isArray(schema)) return schema.flatMap(propertyNames);
  if (typeof schema !== "object" || schema === null) return [];
  const own = Object.entries(schema as Record<string, unknown>).flatMap(([key, value]) =>
    key === "properties" && typeof value === "object" && value !== null
      ? [...Object.keys(value), ...propertyNames(Object.values(value as Record<string, unknown>))]
      : propertyNames(value),
  );
  return own;
}

async function listedTools(): Promise<ListedTool[]> {
  const t = await outreachTeam(api);
  const response = await rpc(api, t.memberToken, "tools/list");
  const body = await response.json<RpcAnswer>();
  const names = new Set(agentToolsOf(api.app).map((tool) => tool.name));
  return ((body.result?.tools ?? []) as ListedTool[]).filter((tool) => names.has(tool.name));
}

describe("what an agent may do", () => {
  it("T-089 no tool takes a password, secret, token or key", async () => {
    const tools = await listedTools();
    expect(tools).toHaveLength(agentToolsOf(api.app).length);
    for (const tool of tools) {
      expect(tool.inputSchema, tool.name).toBeDefined();
      for (const name of propertyNames(tool.inputSchema))
        expect(name, tool.name).not.toMatch(/password|secret|token|api_?key|credential/i);
    }
  });

  it("T-089 no tool launches, resumes, approves, enrols or sends; link-only tools say where a person does it", async () => {
    const tools = await listedTools();
    for (const tool of tools)
      expect(tool.name).not.toMatch(/launch|resume|approve|enrol|send|undo|discard|schedule/);
    for (const name of ["launch_campaign", "resume_campaign", "approve_angle", "enrol_contact"]) {
      const t = await outreachTeam(api);
      const body = await (
        await rpc(api, t.memberToken, "tools/call", { name, arguments: {} })
      ).json<RpcAnswer>();
      expect(body.error ?? body.result?.isError, name).toBeTruthy();
    }
    const handoff = tools.find((tool) => tool.name === "get_handoff_link");
    expect(handoff?.annotations?.["readOnlyHint"]).toBe(true);
    expect(handoff?.description).toMatch(/starts real email/);
  });

  it("T-089 the write tools are exactly the listed ones, each saying it sends no email or waits for a person", async () => {
    const tools = await listedTools();
    const writes = tools.filter((tool) => tool.annotations?.["readOnlyHint"] !== true);
    expect(writes.map((tool) => tool.name).sort()).toEqual([...WRITES].sort());
    for (const tool of writes)
      expect(tool.description, tool.name).toMatch(
        /nothing is sent|sends no email|only then is it sent|stops|sending stops/i,
      );
    for (const name of [
      "draft_offer_from_url",
      "message_persona_builder",
      "search_discovery",
      "research_companies",
      "start_calibration",
    ])
      expect(tools.find((tool) => tool.name === name)?.description, name).toMatch(/credits/);
  });

  it("AC-F050-3 T-089 CR-122 a plan without agent writes refuses write tools, route tools too, and keeps reads and links", async () => {
    const billing = hosted();
    const t = await outreachTeam(api);
    billing.fake.setPlan(t.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    const write = await callTool(api, t.memberToken, "create_sequence", { sequence: SEQUENCE });
    expect(refusal(write)).toMatchObject({
      code: "forbidden",
      details: { code: "billing.feature_not_in_plan" },
    });
    const routeWrite = await callTool(api, t.memberToken, "save_saved_view", {
      name: "Mine",
      body: { filters: { view: "mine", mailboxId: null, filter: "all", query: null } },
    });
    expect(refusal(routeWrite)).toMatchObject({ details: { code: "billing.feature_not_in_plan" } });
    await answered(api, t.memberToken, "list_sequences", {});
    await answered(api, t.memberToken, "list_saved_views", {});
    await answered(api, t.memberToken, "get_smtp_connect_link", {});
    await answered(api, t.memberToken, "get_app_link", { action: "save_crm_key" });
  });
});

describe("links to the app", () => {
  it("T-089 the app's origin is the first app origin, else the API's with api swapped for app", () => {
    expect(siblingAppOrigin("https://coldmailer-api.zorli.workers.dev")).toBe(
      "https://coldmailer-app.zorli.workers.dev",
    );
    expect(siblingAppOrigin("https://api.example.com")).toBe("https://app.example.com");
    expect(siblingAppOrigin("https://mail.example.com")).toBeNull();
    expect(siblingAppOrigin("http://localhost:8787")).toBeNull();
    const policy = { source: "derived", origins: [], site: "example.com" } as const;
    const config = (origins: string[]) => ({
      ok: true as const,
      config: {
        apiBaseUrl: "https://api.example.com",
        appOrigins: origins,
        appOriginPolicy: { ...policy, origins },
        buildbase: { serverUrl: "https://bb.example.com", orgId: "org", clientId: "client" },
      },
    });
    expect(appOriginOf(config(["https://console.example.com"]))).toBe(
      "https://console.example.com",
    );
    expect(appOriginOf(config([]))).toBe("https://app.example.com");
    expect(appOriginOf({ ok: false, missing: ["API_BASE_URL"] })).toBeNull();
  });
});
