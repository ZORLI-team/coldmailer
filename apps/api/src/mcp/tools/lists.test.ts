// CR-212: an agent pages through every list the same way, with `cursor`,
// says how much it wants with `limit` and `fields`, and learns of no field
// that another one replaced. Against the fake BuildBase; fake values only.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { rpc, type RpcAnswer } from "../fixtures/mcp.ts";
import { answered, OFFER, outreachTeam } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

interface ListedTool {
  name: string;
  inputSchema: { properties?: Record<string, { description?: string }> };
}

interface OfferPage {
  items: { id: string }[];
  nextCursor: string | null;
}

describe("list tools (CR-212)", () => {
  it("CR-212 every tool with pages takes cursor and says what it is, and none an older field", async () => {
    const t = await outreachTeam(api);
    const body = await (await rpc(api, t.ownerToken, "tools/list")).json<RpcAnswer>();
    const tools = (body.result?.tools ?? []) as ListedTool[];
    const paged = tools.filter((tool) => tool.inputSchema.properties?.["cursor"] !== undefined);
    expect(paged.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "list_campaigns",
        "list_companies",
        "list_events",
        "list_offers",
        "list_personas",
        "list_review_queue",
        "list_sequences",
        "list_threads",
        "list_waiting_drafts",
      ]),
    );
    for (const { name, inputSchema } of paged) {
      const fields = inputSchema.properties ?? {};
      expect(fields["cursor"]?.description, name).toContain("`nextCursor`");
      for (const older of ["before", "after", "offset", "page"])
        expect(fields, name).not.toHaveProperty(older);
    }
  });

  it("CR-239 a list tool says which fields it takes, and the list takes each of them", async () => {
    const t = await outreachTeam(api);
    const body = await (await rpc(api, t.ownerToken, "tools/list")).json<RpcAnswer>();
    const tools = (body.result?.tools ?? []) as ListedTool[];
    for (const name of [
      "list_campaigns",
      "list_companies",
      "list_offers",
      "list_personas",
      "list_review_queue",
      "list_sequences",
      "list_threads",
      "list_waiting_drafts",
    ]) {
      const tool = tools.find((each) => each.name === name);
      const words = tool?.inputSchema.properties?.["fields"]?.description ?? "";
      const names = [...(words.split("The names there are:")[1] ?? "").matchAll(/`(\w+)`/g)];
      expect(names.length, name).toBeGreaterThan(1);
      const fields = names.map(([, field]) => field).join(",");
      const page = await answered(api, t.ownerToken, name, { fields });
      expect(page, name).toHaveProperty("items");
    }
  });

  it("CR-212 a tool reads a list page by page, with the fields asked for", async () => {
    const t = await outreachTeam(api);
    const tool = async (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    for (const name of ["First", "Second"])
      await tool("create_offer", { offer: { ...OFFER, name } });
    const asked = { limit: 1, fields: "id,name" };
    const first = (await tool("list_offers", asked)) as unknown as OfferPage;
    expect(first.items).toEqual([{ id: expect.any(String) as string, name: "Second" }]);
    const last = (await tool("list_offers", {
      ...asked,
      cursor: first.nextCursor,
    })) as unknown as OfferPage;
    expect(last.items).toEqual([{ id: expect.any(String) as string, name: "First" }]);
    expect(last.nextCursor).toBeNull();
  });
});
