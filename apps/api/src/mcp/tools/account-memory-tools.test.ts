// CR-131 over MCP: suggested commitments, re-reading old memory and the
// timeline are actions of the grouped manage_account_memory and an option of
// get_company, so the API's tools stay within MCP_TOOLS_MAX. Re-reading is
// an Owner's or Admin's (`settings.update`), as the route checks. Against
// the fake BuildBase; fake values only, nothing is sent.
import { MCP_TOOLS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { createApp } from "../../http/app.ts";
import { registeredRoutes } from "../../http/registry.ts";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, outreachTeam, refusal } from "../fixtures/outreach.ts";
import { ACCOUNT_DECISIONS } from "./decisions-accounts.ts";
import { OUTREACH_TOOLS, routeToolsOf } from "./index.ts";

const api = useWebhooksApi();

describe("account memory's CR-131 actions over MCP", () => {
  it("CR-131 suggestions and the re-read are actions of manage_account_memory, the timeline is get_company's, within MCP_TOOLS_MAX", () => {
    const of = (operation: string) => {
      const decision = ACCOUNT_DECISIONS[operation];
      if (decision === undefined) return null;
      if (decision.tool !== undefined) return decision.tool;
      return decision.access === "read" || decision.access === "write"
        ? [decision.group?.action, decision.access]
        : null;
    };
    expect(of("listAccountSuggestions")).toEqual(["list_suggestions", "read"]);
    expect(of("confirmAccountSuggestion")).toEqual(["confirm_suggestion", "write"]);
    expect(of("dismissAccountSuggestion")).toEqual(["dismiss_suggestion", "write"]);
    expect(of("rereadAccountMemory")).toEqual(["reread_old_memory", "write"]);
    expect(of("getCompanyTimeline")).toBe("get_company");
    const tools = routeToolsOf(registeredRoutes(createApp()));
    expect(tools.filter((each) => each.name === "manage_account_memory")).toHaveLength(1);
    expect([...OUTREACH_TOOLS, ...tools].length).toBeLessThanOrEqual(MCP_TOOLS_MAX);
  });

  it("CR-131 an agent lists suggestions, re-reads as an Owner and reads the timeline with get_company", async () => {
    const t = await outreachTeam(api);
    const member = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    await member("import_companies", { import: { source: "domains", domains: "acme.example" } });
    const listed = await member("list_companies", {});
    const id = String((listed["items"] as { id: string }[])[0]?.id);
    expect(await member("manage_account_memory", { action: "list_suggestions", id })).toMatchObject(
      { items: [] },
    );
    const missing = refusal(
      await callTool(api, t.memberToken, "manage_account_memory", {
        action: "confirm_suggestion",
        id,
        suggestionId: "cms_01JC0000000000000000000000",
        body: {},
      }),
    );
    expect(missing).toMatchObject({ details: { code: "account.suggestion_not_found" } });

    const refused = refusal(
      await callTool(api, t.memberToken, "manage_account_memory", { action: "reread_old_memory" }),
    );
    expect(refused).toMatchObject({ code: "forbidden" });
    const reread = await answered(api, t.ownerToken, "manage_account_memory", {
      action: "reread_old_memory",
      body: {},
    });
    expect(reread).toMatchObject({
      priceLocks: 0,
      introductionsDropped: 0,
      suggested: 0,
      next: null,
      app_url: `${APP}/settings/attributes`,
    });

    await member("manage_account_memory", {
      action: "add_note",
      id,
      body: { text: "Ana signs off on tools." },
    });
    const plain = await member("get_company", { companyId: id });
    expect(plain["timeline"]).toBeUndefined();
    const company = await member("get_company", { companyId: id, timeline: true });
    expect(company["timeline"]).toMatchObject({
      items: [{ type: "note_added", text: "Ana signs off on tools.", version: 1 }],
      next: null,
    });
  });
});
