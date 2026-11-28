// CR-127: an agent defines attributes and reads and sets their values with
// one grouped tool, picking each by its action, as the person who granted
// it. A company read also answers the values set on the company and its
// people. The tool is not destructive, since archiving and clearing can be
// undone. CR-128: a member value is set only on a member of the workspace,
// as BuildBase lists them. Against the fake BuildBase; fake values only,
// nothing is sent.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { createApp } from "../../http/app.ts";
import { registeredRoutes } from "../../http/registry.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, outreachTeam, refusal } from "../fixtures/outreach.ts";
import { ATTRIBUTE_DECISIONS } from "./decisions-attributes.ts";
import { OUTREACH_TOOLS, routeToolsOf } from "./index.ts";

const api = useWebhooksApi();

describe("attributes over MCP", () => {
  it("CR-127 every attribute route is an action of manage_attributes, and the API's tools stay within MCP_TOOLS_MAX", () => {
    const actions = Object.values(ATTRIBUTE_DECISIONS).map((decision) =>
      decision.tool === undefined && (decision.access === "read" || decision.access === "write")
        ? [decision.group?.name, decision.group?.action, decision.access]
        : null,
    );
    expect(actions).toEqual([
      ["manage_attributes", "list", "read"],
      ["manage_attributes", "create", "write"],
      ["manage_attributes", "update", "write"],
      ["manage_attributes", "archive", "write"],
      ["manage_attributes", "restore", "write"],
      ["manage_attributes", "get_values", "read"],
      ["manage_attributes", "set_value", "write"],
      ["manage_attributes", "clear_value", "write"],
    ]);
    const tools = routeToolsOf(registeredRoutes(createApp()));
    const tool = tools.find((each) => each.name === "manage_attributes");
    expect(tool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect([...OUTREACH_TOOLS, ...tools].length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
  });

  it("CR-127 manage_attributes defines and sets by action, and get_company answers the values", async () => {
    const t = await outreachTeam(api);
    const member = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    const owner = (name: string, args: Record<string, unknown>) =>
      answered(api, t.ownerToken, name, args);
    await member("import_companies", { import: { source: "domains", domains: "acme.example" } });
    const listed = await member("list_companies", {});
    const id = String((listed["items"] as { id: string }[])[0]?.id);
    const defined = await owner("manage_attributes", {
      action: "create",
      body: {
        key: "price_quote_currency",
        title: "Quote currency",
        description: "Quote prices in this currency. Only mention it if they ask about price.",
        appliesTo: "company",
        valueType: "choice",
        choices: ["EUR", "USD"],
      },
    });
    expect(defined).toMatchObject({
      key: "price_quote_currency",
      app_url: `${APP}/settings/attributes`,
    });
    const all = await member("manage_attributes", { action: "list", appliesTo: "company" });
    expect((all["items"] as { key: string }[]).map((each) => each.key)).toEqual([
      "price_quote_currency",
    ]);
    const set = await member("manage_attributes", {
      action: "set_value",
      target: "company",
      entityId: id,
      attributeId: defined["id"],
      body: { value: "EUR" },
    });
    expect(set).toMatchObject({ key: "price_quote_currency", value: "EUR" });
    const company = await member("get_company", { companyId: id });
    expect(company["account"]).toMatchObject({
      attributes: { company: [{ key: "price_quote_currency", value: "EUR" }], contacts: [] },
    });
    const values = await member("manage_attributes", {
      action: "get_values",
      target: "company",
      entityId: id,
    });
    expect(values["items"]).toMatchObject([{ key: "price_quote_currency", value: "EUR" }]);
  });

  it("CR-128 set_value on a member checks the id against the workspace's members in BuildBase", async () => {
    const t = await outreachTeam(api);
    const owner = (name: string, args: Record<string, unknown>) =>
      answered(api, t.ownerToken, name, args);
    const calendar = await owner("manage_attributes", {
      action: "create",
      body: {
        key: "calendar_link",
        title: "Calendar link",
        description: "Offer this link when they want to meet.",
        appliesTo: "member",
        valueType: "text",
      },
    });
    const setOn = (entityId: string) => ({
      action: "set_value",
      target: "member",
      entityId,
      attributeId: calendar["id"],
      body: { value: "https://cal.example/sam" },
    });
    expect(await owner("manage_attributes", setOn(t.member._id))).toMatchObject({
      key: "calendar_link",
      value: "https://cal.example/sam",
    });
    const outsider = api.fake.addUser({ email: `outsider-${crypto.randomUUID()}@example.com` });
    const refused = refusal(
      await callTool(api, t.ownerToken, "manage_attributes", setOn(outsider._id)),
    );
    expect(refused).toMatchObject({
      code: "not_found",
      details: { code: "attribute.member_not_found" },
    });
  });
});
