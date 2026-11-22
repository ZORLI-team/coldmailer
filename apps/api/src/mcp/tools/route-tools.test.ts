// CR-122: every API route has one agent decision, and the MCP route tools are
// built from them. The guard here fails when a route is added without a
// decision, or a decision outlives its route; what stays a person's (email,
// secrets, admin, outside callers, sign-in, MCP itself) never becomes a tool.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { createApp } from "../../http/app.ts";
import { registeredRoutes, type RegisteredRoute } from "../../http/registry.ts";
import { ADMIN_DECISIONS } from "./decisions-admin.ts";
import { OUTREACH_DECISIONS } from "./decisions-outreach.ts";
import { WORKSPACE_DECISIONS } from "./decisions-workspace.ts";
import { AGENT_DECISIONS, OUTREACH_TOOLS, routeToolsOf, snakeCase } from "./index.ts";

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
  "undoDraftApproval",
  "enrolContact",
  "resumeMailboxSends",
  "replayDeadLetter",
  "updateSetting",
];

describe("every route's agent decision", () => {
  it("CR-122 every registered route has an operationId and exactly one decision", () => {
    expect(routes.length).toBeGreaterThan(0);
    const ids = routes.map(idOf);
    for (const route of routes) expect(idOf(route), `${route.method} ${route.path}`).not.toBe("");
    expect(new Set(ids).size).toBe(ids.length);
    const missing = ids.filter((id) => AGENT_DECISIONS[id] === undefined);
    expect(missing, "routes without an agent decision").toEqual([]);
    const groups = [WORKSPACE_DECISIONS, OUTREACH_DECISIONS, ADMIN_DECISIONS];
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
    }
    expect(AGENT_DECISIONS["connectSmtpMailbox"]).toEqual({
      access: "link",
      tool: "get_smtp_connect_link",
    });
  });
});

describe("the route tools", () => {
  const tools = routeToolsOf(routes);

  it("CR-122 one tool per read or write decision without a hand-written tool, and get_app_link for the links", () => {
    const expected = routes.filter((route) => {
      const decision = decisionOf(route);
      return (
        decision?.tool === undefined &&
        (decision?.access === "read" || decision?.access === "write")
      );
    });
    const names = tools.map((tool) => tool.name);
    expect(names).toHaveLength(expected.length + 1);
    expect(names).toContain("get_app_link");
    for (const route of expected) {
      const decision = decisionOf(route);
      const name =
        decision?.tool === undefined &&
        (decision?.access === "read" || decision?.access === "write")
          ? decision.name
          : undefined;
      expect(names, idOf(route)).toContain(name ?? snakeCase(idOf(route)));
    }
  });

  it("CR-122 names are unique beside the hand-written tools, and the API's tools stay within MCP_TOOLS_MAX", () => {
    const all = [...OUTREACH_TOOLS, ...tools].map((tool) => tool.name);
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
    expect(snakeCase("listCampaignEnrollments")).toBe("list_campaign_enrollments");
  });
});
