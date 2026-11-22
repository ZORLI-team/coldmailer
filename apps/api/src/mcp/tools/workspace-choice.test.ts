// T-089 (CR-112, the owner's request of 2026-11-21): a tool called with no
// workspace id acts in the pinned workspace or the person's only one. With
// two or more it names them so the agent can choose, and with none it says
// so. A given id is used, and the routes still check the person belongs to
// it. Against the fake BuildBase, which lists each person's workspaces for
// their session. Fake values only.
import { seedWorkspace } from "@ce/testing/seed";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { agentToken, callTool, mcpTeam } from "../fixtures/mcp.ts";
import { refusal } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

describe("the workspace a tool acts in", () => {
  it("T-089 one workspace: a tool without workspaceId acts in it", async () => {
    const t = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    const result = await callTool(api, token, "list_mailboxes", {});
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toHaveProperty("items");
  });

  it("T-089 two or more: a tool without workspaceId refuses, naming each with its id", async () => {
    const t = await mcpTeam(api);
    const second = seedWorkspace(api.fake, {
      name: `Second ${crypto.randomUUID()}`,
      owner: { email: t.member.email },
    });
    await api.send("workspace.created", { workspace: second.workspace });
    const token = await agentToken(api, t.member);
    const error = refusal(await callTool(api, token, "list_mailboxes", {}));
    expect(error.code).toBe("bad_request");
    expect(error.details).toMatchObject({ code: "auth.workspace_required" });
    const named = JSON.stringify(error.details?.["workspaces"]);
    expect(named).toContain(t.buildBaseId);
    expect(named).toContain(second.workspace._id);
    expect(named).toContain(second.workspace.name);
    // Naming one, or pinning the connection, picks it.
    const given = await callTool(api, token, "list_mailboxes", { workspaceId: t.buildBaseId });
    expect(given.isError).not.toBe(true);
  });

  it("T-089 none: a tool without workspaceId says the person has no workspace yet", async () => {
    const loner = api.fake.addUser({ email: `loner-${crypto.randomUUID()}@example.com` });
    const token = await agentToken(api, loner);
    const error = refusal(await callTool(api, token, "list_mailboxes", {}));
    expect(error.code).toBe("not_found");
    expect(error.details).toMatchObject({ code: "auth.no_workspace" });
  });

  it("T-089 a given workspaceId is used, and one the person does not belong to is refused", async () => {
    const t = await mcpTeam(api);
    const other = await mcpTeam(api);
    const token = await agentToken(api, t.member);
    const mine = await callTool(api, token, "list_mailboxes", { workspaceId: t.buildBaseId });
    expect(mine.isError).not.toBe(true);
    const elsewhere = await callTool(api, token, "list_mailboxes", {
      workspaceId: other.buildBaseId,
    });
    expect(refusal(elsewhere).code).toBe("forbidden");
  });
});
