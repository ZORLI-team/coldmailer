// T-089 (CR-112, the owner's decisions of 2026-11-21; CR-122 adds the route
// tools): what an agent may do over MCP. No tool takes a password or other secret; no tool launches or
// resumes a campaign, approves a reviewed contact or a reply, or enrols a
// contact (a link-only tool answers the app's screen); the write tools are
// exactly the listed ones, each gated by the plan in hosted mode; and the
// app's address is found as the App Worker finds the API's. Against the fake
// BuildBase; fake values only.
import { siblingOrigin } from "@ce/core/deployment";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { useHostedBilling } from "../../platform/billing/fixtures/hosted.ts";
import { callTool, rpc, type RpcAnswer } from "../fixtures/mcp.ts";
import { answered, outreachTeam, refusal, SEQUENCE } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";
import { appOriginOf } from "./links.ts";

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
  "draft_persona_from_offer",
  "update_persona",
  "message_persona_builder",
  "start_persona_from_template",
  "create_sequence",
  "update_sequence",
  "start_sequence_from_template",
  "import_companies",
  "research_companies",
  "create_campaign",
  "update_campaign",
  "pause_campaign",
  "archive_campaign",
  // CR-122: route tools whose decision is `write` (decisions-*.ts).
  "set_thread_intent",
  // CR-127: saving and removing a view became one tool by action.
  "manage_saved_view",
  "remove_domain",
  "write_domain_records",
  // CR-180: adding and removing an answer became one tool by action.
  "manage_offer_answers",
  "reset_persona_builder",
  "stop_sequence_contact",
  "move_back_company",
  // CR-185: starting and marking became one tool by action, as did both kinds of tracking.
  "calibrate_persona",
  // CR-181: applying and dismissing became one tool by action.
  "answer_persona_proposal",
  "stop_persona_research",
  "write_first_emails",
  "import_do_not_contact",
  "set_tracking",
  // CR-163: archiving and restoring (CR-123 FLOW-9), one tool by action.
  "archive_or_restore_item",
  // CR-163: what the agent could not do before; the test email goes only to the person.
  "manage_signature",
  "email_yourself_a_test",
  "sync_mailbox",
  // CR-168: stops one mailbox's sends; resuming stays a person's.
  "pause_mailbox",
  "update_contact",
  "improve_first_email",
  // CR-125: every update that neither sends nor takes a secret.
  "reject_angle",
  "withdraw_reply_draft",
  "settle_stuck_message",
  "remove_do_not_contact",
  // CR-164: a person who asked not to be emailed.
  "never_email_person",
  "choose_model",
  "update_workspace_setting",
  "change_item_scope",
  "manage_tracking_domain",
  // CR-124: a company's account memory, one tool by action.
  "manage_account_memory",
  // CR-127: attributes of companies, contacts and members, one tool by action.
  "manage_attributes",
  // CR-180: the site signals a workspace defines, one tool by action.
  "manage_site_signals",
  // CR-185: an agent's own work on tasks, and the list of them, one tool each by action.
  "do_tasks",
  "manage_tasks",
];

/** What a credential's field is called. */
const SECRET_NAME = /password|secret|token|api_?key|credential/i;

/**
 * Field names that match SECRET_NAME but hold no credential, each with what
 * it is (CR-125). Each must be a number wherever a tool takes it.
 */
const NOT_SECRETS: Readonly<Record<string, string>> = {
  maxTokens: "the most tokens a model may write (choose_model)",
};

interface ListedTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
  annotations?: Record<string, boolean>;
}

type Property = [name: string, schema: Record<string, unknown>];

/** Every property anywhere in a JSON schema, with its own schema. */
function properties(schema: unknown): Property[] {
  if (Array.isArray(schema)) return schema.flatMap(properties);
  if (typeof schema !== "object" || schema === null) return [];
  return Object.entries(schema as Record<string, unknown>).flatMap(([key, value]) =>
    key === "properties" && typeof value === "object" && value !== null
      ? [
          ...Object.entries(value as Record<string, Record<string, unknown>>),
          ...properties(Object.values(value as Record<string, unknown>)),
        ]
      : properties(value),
  );
}

/** The JSON types a property's schema allows, through anyOf (a nullable number). */
function typesOf(schema: Record<string, unknown>): unknown[] {
  const own = schema["type"];
  const variants = Array.isArray(schema["anyOf"])
    ? (schema["anyOf"] as Record<string, unknown>[])
    : [];
  return [
    ...(Array.isArray(own) ? (own as unknown[]) : own === undefined ? [] : [own]),
    ...variants.flatMap(typesOf),
  ];
}

/** A property that names a credential: SECRET_NAME, unless NOT_SECRETS lists it as a number. */
function namesSecret([name, schema]: Property): boolean {
  if (!SECRET_NAME.test(name)) return false;
  if (NOT_SECRETS[name] === undefined) return true;
  const types = typesOf(schema).filter((type) => type !== "null");
  return types.length === 0 || types.some((type) => type !== "integer" && type !== "number");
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
      for (const property of properties(tool.inputSchema))
        expect(namesSecret(property), `${tool.name}: ${property[0]}`).toBe(false);
    }
  });

  it("CR-125 a field allowed past the secret-name check is a number where a tool takes it, and is used", async () => {
    const all = (await listedTools()).flatMap((tool) => properties(tool.inputSchema));
    for (const name of Object.keys(NOT_SECRETS)) {
      const uses = all.filter(([used]) => used === name);
      expect(uses.length, name).toBeGreaterThan(0);
      for (const use of uses)
        expect(typesOf(use[1]).filter((type) => type !== "null")).toEqual(["integer"]);
    }
    for (const name of [
      "apiToken",
      "accessToken",
      "token",
      "smtpPassword",
      "apiKey",
      "webhookSecret",
    ])
      expect(namesSecret([name, { type: "string" }]), name).toBe(true);
    expect(namesSecret(["maxTokens", { type: "string" }])).toBe(true);
    expect(namesSecret(["maxTokens", { anyOf: [{ type: "integer" }, { type: "null" }] }])).toBe(
      false,
    );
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
      "draft_persona_from_offer",
      "message_persona_builder",
      "research_companies",
      "calibrate_persona",
    ])
      expect(tools.find((tool) => tool.name === name)?.description, name).toMatch(/credits/);
  });

  it("AC-F050-3 T-089 CR-122 CR-125 a plan without agent writes refuses write tools, route tools too, and keeps reads and links", async () => {
    const billing = hosted();
    const t = await outreachTeam(api);
    billing.fake.setPlan(t.buildBaseId, { planSlug: "free", features: {}, limits: {} });
    const write = await callTool(api, t.memberToken, "create_sequence", { sequence: SEQUENCE });
    expect(refusal(write)).toMatchObject({
      code: "forbidden",
      details: { code: "billing.feature_not_in_plan" },
    });
    const routeWrite = await callTool(api, t.memberToken, "manage_saved_view", {
      action: "save",
      name: "Mine",
      body: { filters: { view: "mine", mailboxId: null, filter: "all", query: null } },
    });
    expect(refusal(routeWrite)).toMatchObject({ details: { code: "billing.feature_not_in_plan" } });
    for (const [name, args] of [
      ["update_workspace_setting", { section: "sending_pause", body: { value: { paused: true } } }],
      ["choose_model", { action: "remove", level: "workspace" }],
    ] as const) {
      const refused = await callTool(api, t.ownerToken, name, args);
      expect(refusal(refused), name).toMatchObject({
        details: { code: "billing.feature_not_in_plan" },
      });
    }
    await answered(api, t.memberToken, "list_sequences", {});
    await answered(api, t.memberToken, "list_saved_views", {});
    // A grouped tool's read action is a read, though the tool also writes.
    await answered(api, t.memberToken, "manage_attributes", { action: "list" });
    const groupedWrite = await callTool(api, t.ownerToken, "manage_attributes", {
      action: "create",
      body: { subject: "company", key: "tier", label: "Tier", type: "text" },
    });
    expect(refusal(groupedWrite)).toMatchObject({
      details: { code: "billing.feature_not_in_plan" },
    });
    await answered(api, t.memberToken, "get_smtp_connect_link", {});
    await answered(api, t.memberToken, "get_app_link", { action: "create_api_key" });
  });
});

describe("links to the app", () => {
  it("T-089 the app's origin is the first app origin, else the API's with api swapped for app", () => {
    expect(siblingOrigin("https://zorli-api.zorli.workers.dev", "api")).toBe(
      "https://zorli-app.zorli.workers.dev",
    );
    expect(siblingOrigin("https://api.example.com", "api")).toBe("https://app.example.com");
    expect(siblingOrigin("https://mail.example.com", "api")).toBeNull();
    expect(siblingOrigin("http://localhost:8787", "api")).toBeNull();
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
