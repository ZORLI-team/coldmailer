// CR-122: the MCP route tools through the MCP endpoint, as the granting
// person: path parameters, query and JSON body reach the route, which
// checks them and the person's permission itself; a write answers app_url
// (the plan gate is in coverage.test.ts); every answer ends with the
// untrusted-data note; get_app_link answers the screen for what stays a
// person's. Against the fake BuildBase; fake values only, nothing is sent.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { AGENT_UNTRUSTED_DATA_NOTE } from "../../platform/buildbase/index.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, OFFER, outreachTeam, refusal } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

const FILTERS = { view: "mine", mailboxId: null, filter: "needs_reply", query: null };

describe("route tools over MCP", () => {
  it("CR-122 a write sends the path parameter and body, answers app_url and the note; the route checks the input", async () => {
    const t = await outreachTeam(api);
    const offer = await answered(api, t.memberToken, "create_offer", { offer: OFFER });
    const offerId = String(offer["id"]);
    const added = await callTool(api, t.memberToken, "manage_offer_answers", {
      action: "add",
      id: offerId,
      body: { question: "Does it work with Xero?", answer: "Yes, Xero and QuickBooks Online." },
    });
    expect(added.isError).not.toBe(true);
    expect(added.structuredContent?.["app_url"]).toBe(`${APP}/offers/${offerId}`);
    expect(added.content?.at(-1)?.text).toBe(AGENT_UNTRUSTED_DATA_NOTE);
    const read = await answered(api, t.memberToken, "get_offer", { offerId });
    expect(JSON.stringify(read)).toContain("Does it work with Xero?");

    const invalid = await callTool(api, t.memberToken, "manage_offer_answers", {
      action: "add",
      id: offerId,
    });
    expect(refusal(invalid)).toMatchObject({
      code: "bad_request",
      details: { code: "validation.invalid_input" },
    });
    const noId = await callTool(api, t.memberToken, "manage_offer_answers", {
      action: "add",
      body: {},
    });
    expect(refusal(noId)).toMatchObject({ code: "bad_request", details: { field: "id" } });
  });

  it("CR-122 put, read and delete reach their routes, with an encoded path parameter", async () => {
    const t = await outreachTeam(api);
    const name = "Needs reply / mine";
    const saved = await answered(api, t.memberToken, "manage_saved_view", {
      action: "save",
      name,
      body: { filters: FILTERS },
    });
    expect(saved["app_url"]).toBe(`${APP}/inbox`);
    const listed = await answered(api, t.memberToken, "manage_saved_view", { action: "list" });
    expect(JSON.stringify(listed["items"])).toContain(name);
    await answered(api, t.memberToken, "manage_saved_view", { action: "remove", name });
    expect(
      (await answered(api, t.memberToken, "manage_saved_view", { action: "list" }))["items"],
    ).toEqual([]);
  });

  it("CR-224 an archived item is found again and brought back", async () => {
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    const { id } = await tool("create_offer", { offer: OFFER });
    await tool("archive_or_restore_item", { action: "archive_offer", id });
    expect((await tool("list_offers", {}))["items"]).toEqual([]);
    expect((await tool("list_offers", { archived: true }))["items"]).toMatchObject([{ id }]);
    await tool("archive_or_restore_item", { action: "restore_offer", id });
    expect((await tool("list_offers", {}))["items"]).toMatchObject([{ id }]);
    for (const list of ["list_personas", "list_sequences", "list_companies"])
      expect((await tool(list, { archived: true }))["items"], list).toEqual([]);
    expect((await tool("list_companies", { stage: "researching" }))["items"]).toEqual([]);
  });

  it("CR-122 the route's permission decides, as in the app", async () => {
    const t = await outreachTeam(api);
    const refused = await callTool(api, t.memberToken, "list_events", { limit: 5 });
    expect(refusal(refused).code).toBe("forbidden");
    const events = await answered(api, t.ownerToken, "list_events", { limit: 5 });
    expect(events).toHaveProperty("items");
  });

  it("CR-122 get_app_link answers the screen where a person does it, and changes nothing", async () => {
    const t = await outreachTeam(api);
    const apiKey = await answered(api, t.memberToken, "get_app_link", { action: "create_api_key" });
    expect(apiKey["app_url"]).toBe(`${APP}/settings/developers`);
    expect(String(apiKey["needsPerson"])).toMatch(/password, secret or key/);
    const enrol = await answered(api, t.memberToken, "get_app_link", { action: "enrol_contact" });
    expect(String(enrol["needsPerson"])).toMatch(/starts or restarts email/);
    const unknown = await callTool(api, t.memberToken, "get_app_link", {
      action: "launch_campaign",
    });
    expect(unknown.isError).toBe(true);
  });
});
