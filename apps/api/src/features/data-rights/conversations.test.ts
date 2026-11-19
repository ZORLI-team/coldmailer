// T-065: persona agent conversations hold a member's words outside D1
// (CR-069): deleting the member empties theirs (also those from before the
// agent recorded them), and archiving the workspace empties all of its own.
// The agents run on their Durable Objects; the model is the fake server.
import { describe, expect, it } from "vitest";
import {
  archived,
  auditOf,
  created,
  eventsOf,
  member,
  NO_CHANGES,
  provisionedWorkspace,
  send,
  server,
  tell,
  useAgent,
  type As,
} from "./fixtures/data-rights.ts";

useAgent();

async function talked(as: As, key: string) {
  server.reply({ content: { reply: "Noted.", read: [], changes: NO_CHANGES } });
  expect((await tell(as, key, "We sell to agency finance leads.")).status).toBe(200);
}

async function conversation(as: As, key: string) {
  const response = await send("GET", `/v1/personas/${key}/agent`, as);
  return (await response.json<{ messages: unknown[] }>()).messages;
}

describe("persona agent conversations", () => {
  it("AC-F052-2 AC-F052-3 deleting a member empties their conversations, audited, and leaves others'", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const admin = member(workspaceId);
    const leaving = member(workspaceId);
    const staying = member(workspaceId);
    const persona = await created(leaving);
    await talked(leaving, "new");
    await talked(staying, "new");
    expect(await conversation(leaving, "new")).toHaveLength(2);
    const response = await send("POST", "/v1/people/delete", admin, { userId: leaving.userId });
    expect(response.status, await response.clone().text()).toBe(200);
    // The recorded `new` one, plus one per persona of the workspace.
    expect(await response.json()).toMatchObject({ personaConversations: 2, contacts: 0 });
    expect(await conversation(leaving, "new")).toEqual([]);
    expect(await conversation(leaving, persona.id)).toEqual([]);
    expect(await conversation(staying, "new")).toHaveLength(2);
    const [audit] = await auditOf(workspaceId, "persona_conversations.deleted");
    expect(audit).toMatchObject({ actor: admin.userId, subject: `member:${leaving.userId}` });
  });

  it("AC-F052-2 archiving the workspace empties every conversation it recorded", async () => {
    const { workspaceId, archive } = await provisionedWorkspace();
    const one = member(workspaceId);
    const two = member(workspaceId);
    await talked(one, "new");
    await talked(two, "new");
    await archive();
    const [event] = await eventsOf(workspaceId, "workspace.archived");
    if (event === undefined) throw new Error("not archived");
    expect(await archived(event)).toMatchObject({ kind: "processed" });
    const { env } = await import("cloudflare:workers");
    const { builderFor } = await import("../../agents/persona-builder/client.ts");
    for (const each of [one, two]) {
      const agent = await builderFor(env.PERSONA_BUILDER, workspaceId, each.userId, "new");
      expect((await agent.conversation()).messages).toEqual([]);
    }
  });
});
