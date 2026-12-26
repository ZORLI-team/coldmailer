// CR-113: every outreach tool publishes its real input schema. The SDK turns
// a Zod schema it cannot represent (a `transform`) into an empty object
// schema, which agents cannot fill. Against the fake BuildBase.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { rpc, type RpcAnswer } from "../fixtures/mcp.ts";
import { outreachTeam } from "../fixtures/outreach.ts";
import { agentToolsOf } from "./index.ts";
import { SENDING_PAUSE_SECTION } from "./person-changes.ts";

const api = useWebhooksApi();

interface ListedTool {
  name: string;
  description?: string;
  inputSchema?: { properties?: Record<string, unknown> };
  annotations?: { destructiveHint?: boolean };
}

const toolOf = (name: string): ListedTool | undefined =>
  (agentToolsOf(api.app) as readonly unknown[] as ListedTool[]).find((tool) => tool.name === name);
const published = (name: string): string => {
  const input = toolOf(name)?.inputSchema;
  return JSON.stringify(input instanceof z.ZodType ? z.toJSONSchema(input) : input);
};

describe("published input schemas", () => {
  it("CR-224 a field keeps the description its route gives it, in generated and hand-written tools", () => {
    expect(published("update_workspace_setting")).toContain(SENDING_PAUSE_SECTION);
    expect(published("update_contact")).toMatch(/never a guess/i);
    expect(published("list_stuck_messages")).toMatch(/"keys":\{[^}]*"description"/);
    expect(published("create_offer")).toMatch(/"oneLiner":\{[^}]*"description"/);
  });

  it("CR-224 a grouped tool says what each action needs, and what an id looks like", () => {
    const tasks = toolOf("manage_tasks");
    expect(tasks?.description).toMatch(/edit: [^(]*\(needs taskId and body with version\)/);
    expect(tasks?.description).toMatch(/email_group: [^(]*\(needs id\)/);
    expect(published("manage_tasks")).toMatch(/"id":\{[^}]*"pattern":"\^egr_/);
  });

  it("CR-224 what an agent reads names no change request, constant or operation of the API", () => {
    for (const { name, description = "" } of agentToolsOf(api.app) as readonly ListedTool[]) {
      expect(description, name).not.toMatch(/\bCR-\d+|\bAC-[A-Z]\d+|\bAI slot/);
      expect(description, name).not.toMatch(/\b[A-Z]+(?:_[A-Z]+)+\b/);
    }
  });

  it("CR-224 a tool that removes something or puts a person on do-not-contact is marked destructive", () => {
    for (const name of ["set_thread_intent", "stop_sequence_contact", "manage_offer_answers"])
      expect(toolOf(name)?.annotations?.destructiveHint, name).toBe(true);
    expect(toolOf("set_thread_intent")?.description).toContain("`out_of_office`");
    expect(toolOf("write_first_emails")?.description).not.toMatch(/credits/);
  });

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
