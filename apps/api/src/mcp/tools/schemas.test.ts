// CR-113: every outreach tool publishes its real input schema. The SDK turns
// a Zod schema it cannot represent (a `transform`) into an empty object
// schema, which agents cannot fill. Against the fake BuildBase.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { rpc, type RpcAnswer } from "../fixtures/mcp.ts";
import { outreachTeam } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";

const api = useWebhooksApi();

interface ListedTool {
  name: string;
  inputSchema?: { properties?: Record<string, unknown> };
}

describe("published input schemas", () => {
  it("CR-113 CR-122 every tool of the API, route tools too, lists its input's properties", async () => {
    const t = await outreachTeam(api);
    const body = await (await rpc(api, t.memberToken, "tools/list")).json<RpcAnswer>();
    const names = new Set(agentToolsOf(api.app).map((tool) => tool.name));
    const tools = ((body.result?.tools ?? []) as ListedTool[]).filter((tool) =>
      names.has(tool.name),
    );
    expect(tools).toHaveLength(agentToolsOf(api.app).length);
    for (const tool of tools) expect(tool.inputSchema?.properties, tool.name).toBeDefined();
  });

  it("CR-113 create_persona publishes the persona's fields", async () => {
    const t = await outreachTeam(api);
    const body = await (await rpc(api, t.memberToken, "tools/list")).json<RpcAnswer>();
    const tool = ((body.result?.tools ?? []) as ListedTool[]).find(
      (listed) => listed.name === "create_persona",
    );
    const persona = tool?.inputSchema?.properties?.["persona"] as
      { properties?: Record<string, unknown> } | undefined;
    expect(Object.keys(persona?.properties ?? {})).toEqual(
      expect.arrayContaining(["name", "titles", "seniority", "companies", "research"]),
    );
  });
});
