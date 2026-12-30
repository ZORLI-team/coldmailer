// CR-122: every API route has one agent decision, and the MCP route tools are
// built from them. The guard here fails when a route is added without a
// decision, or a decision outlives its route; what stays a person's (email,
// secrets, a fresh sign-in, instance admin, outside callers, sign-in, MCP
// itself) never becomes a tool. CR-125: every other update does, some as an
// action of a grouped tool, and turning Pause all sending off stays a person's.
import { BOUNCE_PAUSE_MIN, BOUNCE_PAUSE_RATE, MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../../http/app.ts";
import { registeredRoutes, type RegisteredRoute } from "../../http/registry.ts";
import { settingsSections } from "../../platform/settings/index.ts";
import { ADMIN_DECISIONS } from "./decisions-admin.ts";
import { ACCOUNT_DECISIONS } from "./decisions-accounts.ts";
import { ATTRIBUTE_DECISIONS } from "./decisions-attributes.ts";
import { GOAL_DECISIONS } from "./decisions-goals.ts";
import { SITE_SIGNAL_DECISIONS } from "./decisions-site-signals.ts";
import { TASK_DECISIONS } from "./decisions-tasks.ts";
import { OUTREACH_DECISIONS } from "./decisions-outreach.ts";
import {
  resumesSending,
  SENDING_PAUSE_SECTION,
  WORKSPACE_DECISIONS,
} from "./decisions-workspace.ts";
import { AGENT_DECISIONS, OUTREACH_TOOLS, routeToolsOf, snakeCase } from "./index.ts";
import { settingNeedsPerson, sharesItem } from "./person-changes.ts";

const routes = registeredRoutes(createApp());
const idOf = (route: RegisteredRoute) => route.config?.operationId ?? "";
const decisionOf = (route: RegisteredRoute) => AGENT_DECISIONS[idOf(route)];
const ACCESS = new Set(["read", "write", "link", "never"]);

/** Routes that start email or approve what does: a person's click, by link at most. */
const SENDS_EMAIL = [
  "launchCampaign",
  "resumeCampaign",
  "approveAngle",
  "approveDraft",
  "enrolContact",
  "resumeMailboxSends",
  "replayDeadLetter",
];

/** The tool a generated decision gives its route: its group's, its name, else the operationId's. */
function toolNameOf(route: RegisteredRoute): string | undefined {
  const decision = decisionOf(route);
  if (decision?.tool !== undefined || (decision?.access !== "read" && decision?.access !== "write"))
    return undefined;
  return decision.group?.name ?? decision.name ?? snakeCase(idOf(route));
}

describe("every route's agent decision", () => {
  it("CR-122 every registered route has an operationId and exactly one decision", () => {
    expect(routes.length).toBeGreaterThan(0);
    const ids = routes.map(idOf);
    for (const route of routes) expect(idOf(route), `${route.method} ${route.path}`).not.toBe("");
    expect(new Set(ids).size).toBe(ids.length);
    const missing = ids.filter((id) => AGENT_DECISIONS[id] === undefined);
    expect(missing, "routes without an agent decision").toEqual([]);
    const groups = [
      WORKSPACE_DECISIONS,
      OUTREACH_DECISIONS,
      ACCOUNT_DECISIONS,
      ATTRIBUTE_DECISIONS,
      GOAL_DECISIONS,
      SITE_SIGNAL_DECISIONS,
      TASK_DECISIONS,
      ADMIN_DECISIONS,
    ];
    const sizes = groups.map((group) => Object.keys(group).length);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(Object.keys(AGENT_DECISIONS).length);
    expect(
      Object.keys(AGENT_DECISIONS).filter((id) => !ids.includes(id)),
      "stale",
    ).toEqual([]);
    for (const [id, decision] of Object.entries(AGENT_DECISIONS))
      expect(ACCESS.has(decision.access), id).toBe(true);
  });

  it("CR-122 a decision that names a hand-written tool names one with the same access", () => {
    const tools = new Map(OUTREACH_TOOLS.map((tool) => [tool.name, tool]));
    for (const [id, decision] of Object.entries(AGENT_DECISIONS)) {
      if (decision.tool === undefined) continue;
      const tool = tools.get(decision.tool);
      expect(tool, `${id}: ${decision.tool}`).toBeDefined();
      expect(tool?.annotations?.readOnlyHint, id).toBe(decision.access !== "write");
    }
  });

  it("CR-122 what sends email, takes a secret, is admin or is called from outside never becomes a route tool", () => {
    for (const route of routes) {
      const id = idOf(route);
      const decision = decisionOf(route);
      const generated =
        decision?.tool === undefined &&
        (decision?.access === "read" || decision?.access === "write");
      const permission = route.permission;
      if (permission === "public" || permission.startsWith("instance_settings."))
        expect(decision?.access, id).toBe("never");
      if (
        /\/(auth|setup|webhooks|mcp|deployment|exports|people|unsubscribe)\b|\.well-known/.test(
          route.path,
        )
      )
        expect(decision?.access, id).toBe("never");
      if (/key|secret|token|api-keys|webhook-endpoints/i.test(`${route.path} ${id}`))
        expect(generated, id).toBe(false);
      if (SENDS_EMAIL.includes(id)) expect(generated, id).toBe(false);
      if (SENDS_EMAIL.includes(id)) expect(["link", "never"]).toContain(decision?.access);
      if (route.recentSignIn) expect(generated, `${id} needs a fresh sign-in`).toBe(false);
    }
    expect(AGENT_DECISIONS["connectSmtpMailbox"]).toEqual({
      access: "link",
      tool: "get_smtp_connect_link",
    });
  });
});

describe("the route tools", () => {
  const tools = routeToolsOf(routes);

  it("CR-122 CR-125 one tool per read or write decision or group without a hand-written tool, and get_app_link for the links", () => {
    const expected = new Set(routes.map(toolNameOf).filter((name) => name !== undefined));
    const names = tools.map((tool) => tool.name);
    expect(names).toHaveLength(expected.size + 1);
    expect(names).toContain("get_app_link");
    for (const name of expected) expect(names).toContain(name);
  });

  it("CR-125 a grouped tool takes each of its routes as an action, with the union of their fields", () => {
    const groups = new Map<string, string[]>();
    const writes = new Set<string>();
    for (const decision of Object.values(AGENT_DECISIONS))
      // A group may hold reads beside its writes (CR-127's list and get_values).
      if (
        decision.tool === undefined &&
        (decision.access === "read" || decision.access === "write") &&
        decision.group
      ) {
        groups.set(decision.group.name, [
          ...(groups.get(decision.group.name) ?? []),
          decision.group.action,
        ]);
        if (decision.access === "write") writes.add(decision.group.name);
      }
    expect([...groups.keys()].sort()).toEqual([
      "answer_persona_proposal",
      "archive_or_restore_item",
      "calibrate_persona",
      "get_older_events",
      "manage_account_memory",
      "manage_attributes",
      "manage_goals",
      "manage_offer_answers",
      "manage_saved_view",
      "manage_signature",
      "manage_site_signals",
      "manage_tasks",
      "manage_tracking_domain",
      "manage_wins",
      "reject_angle",
      "set_tracking",
      "test_mailbox",
      "withdraw_reply_draft",
    ]);
    for (const [name, actions] of groups) {
      const tool = tools.find((listed) => listed.name === name);
      const schema = tool?.inputSchema as { properties?: Record<string, { enum?: string[] }> };
      expect(schema.properties?.["action"]?.enum?.toSorted(), name).toEqual(actions.toSorted());
      expect(new Set(actions).size, name).toBe(actions.length);
      expect(tool?.annotations?.readOnlyHint, name).toBe(!writes.has(name));
    }
  });

  it("CR-122 names are unique beside the hand-written tools, and the API's tools stay within MCP_TOOLS_MAX", () => {
    const all = [...OUTREACH_TOOLS, ...tools].map((tool) => tool.name);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
    expect(snakeCase("listCampaignEnrollments")).toBe("list_campaign_enrollments");
  });
});

describe("Pause all sending (CR-125)", () => {
  const pause = (value: unknown) => ({ section: "sending_pause", body: { value, version: 3 } });

  it("CR-125 turning it on is an agent's; turning it off, or any other value of it, is a person's", () => {
    expect(resumesSending(pause({ paused: true }))).toBeUndefined();
    for (const value of [{ paused: false }, {}, { paused: "true" }, null, undefined])
      expect(resumesSending(pause(value)), JSON.stringify(value)).toMatch(/restarts email/);
    expect(resumesSending({ section: "sending_pause" })).toMatch(/restarts email/);
    expect(resumesSending({ section: "send_window", body: { value: {} } })).toBeUndefined();
    expect(AGENT_DECISIONS["updateSetting"]).toMatchObject({
      access: "write",
      name: "update_workspace_setting",
      needsPerson: settingNeedsPerson,
    });
  });

  it("CR-139 the main domain, a blank footer, private mailbox reads and sharing a mailbox are a person's", () => {
    const set = (section: string, value: unknown) => ({ section, body: { value, version: 1 } });
    expect(settingNeedsPerson(set("sending_domains", { mainDomain: null }))).toMatch(/main domain/);
    const footer = { postalAddress: "1 Main St", optOutLine: "Reply stop" };
    expect(settingNeedsPerson(set("compliance_footer", footer))).toBeUndefined();
    expect(settingNeedsPerson(set("compliance_footer", { ...footer, optOutLine: " " }))).toMatch(
      /opt-out/,
    );
    const reads = (on: unknown) => set("private_mailboxes", { adminsCanReadContent: on });
    expect(settingNeedsPerson(reads(false))).toBeUndefined();
    expect(settingNeedsPerson(reads(true))).toMatch(/private mailboxes/);
    expect(settingNeedsPerson(set("send_window", {}))).toBeUndefined();
    // CR-224: the bounce limits of every mailbox at once, as one mailbox's own.
    const bounces = { bouncePauseRate: BOUNCE_PAUSE_RATE, bouncePauseMin: BOUNCE_PAUSE_MIN };
    expect(settingNeedsPerson(set("sending", bounces))).toBeUndefined();
    for (const field of ["bouncePauseRate", "bouncePauseMin"] as const)
      expect(
        settingNeedsPerson(set("sending", { ...bounces, [field]: bounces[field] * 2 })),
      ).toMatch(/bounce/);
    expect(settingNeedsPerson(set("sending_pause", { paused: false }))).toMatch(/restarts email/);
    const scope = (type: string, value: string) => ({ type, id: "x", body: { scope: value } });
    expect(sharesItem(scope("mailbox", "shared"))).toMatch(/every member/);
    expect(sharesItem(scope("mailbox", "personal"))).toBeUndefined();
    expect(sharesItem(scope("offer", "shared"))).toBeUndefined();
    expect(AGENT_DECISIONS["changeResourceScope"]).toMatchObject({ needsPerson: sharesItem });
  });

  it("CR-125 no workspace section update_workspace_setting changes holds a secret", () => {
    const workspace = settingsSections.list().filter((section) => section.scope === "workspace");
    expect(workspace.map((section) => section.key)).toContain(SENDING_PAUSE_SECTION);
    for (const section of workspace) {
      const schema = JSON.stringify(z.toJSONSchema(section.schema, { unrepresentable: "any" }));
      expect(schema, section.key).toContain('"properties"');
      expect(schema, section.key).not.toMatch(/"\w*(password|secret|token|api_?key)\w*":/i);
    }
  });
});
