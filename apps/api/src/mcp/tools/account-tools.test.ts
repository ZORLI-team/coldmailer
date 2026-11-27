// CR-124: an agent reads a company's account with get_company and records,
// corrects and removes what was told, notes and who is who with the one
// grouped tool manage_account_memory, by action, as the granting person.
// Against the fake BuildBase; fake values only, nothing is sent.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { answered, APP, outreachTeam } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

describe("account memory over MCP", () => {
  it("CR-124 manage_account_memory adds and removes by action, and get_company answers the account", async () => {
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    await tool("import_companies", { import: { source: "domains", domains: "acme.example" } });
    const listed = await tool("list_companies", {});
    const id = String((listed["items"] as { id: string }[])[0]?.id);
    const told = await tool("manage_account_memory", {
      action: "add_commitment",
      id,
      body: { kind: "price", text: "The Team plan is $49 per user per month." },
    });
    expect(told).toMatchObject({
      value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
      source: "manual",
      app_url: `${APP}/companies/${id}`,
    });
    await tool("manage_account_memory", {
      action: "add_note",
      id,
      body: { text: "Ana signs off on tools." },
    });
    const company = await tool("get_company", { companyId: id });
    expect(company["account"]).toMatchObject({
      commitments: [{ text: "The Team plan is $49 per user per month." }],
      notes: [{ text: "Ana signs off on tools.", version: 1 }],
    });
    const removed = await tool("manage_account_memory", {
      action: "remove_commitment",
      id,
      commitmentId: told["id"],
    });
    expect(removed["id"]).toBe(told["id"]);
  });
});
