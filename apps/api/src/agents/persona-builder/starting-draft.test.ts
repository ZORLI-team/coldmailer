// The persona agent with no draft in the message (an agent over MCP holds no
// editor): it works on the draft it last wrote, else the persona's current
// version, else an empty persona, so a new conversation no longer fails.
import { describe, expect, it } from "vitest";
import {
  CONTENT,
  created,
  member,
  NO_CHANGES,
  provisionedWorkspace,
  send,
  server,
  useAgent,
  type Conversation,
} from "./fixtures/agent.ts";

useAgent();

async function told(as: ReturnType<typeof member>, key: string, text: string) {
  const response = await send("POST", `/v1/personas/${key}/agent/messages`, as, { text });
  expect(response.status).toBe(200);
  return await response.json<Conversation>();
}

describe("the persona agent without a draft", () => {
  it("AC-F034-3 a new conversation starts from an empty persona, then keeps the draft it wrote", async () => {
    const as = member((await provisionedWorkspace()).workspaceId);
    server.reply({
      content: { reply: "Who buys it?", read: [], changes: { ...NO_CHANGES, name: "Agency lead" } },
    });
    const first = await told(as, "new", "We sell invoicing to agencies.");
    expect(first.draft).toMatchObject({ name: "Agency lead", titles: { values: [] } });

    server.reply({ content: { reply: "Noted.", read: [], changes: NO_CHANGES } });
    const second = await told(as, "new", "Mostly finance leads.");
    expect(second.draft?.name).toBe("Agency lead");
    expect(second.messages).toHaveLength(4);
  });

  it("AC-F034-3 a saved persona's first conversation starts from its current version", async () => {
    const as = member((await provisionedWorkspace()).workspaceId);
    const persona = await created(as);
    server.reply({ content: { reply: "Looks good.", read: [], changes: NO_CHANGES } });
    const answer = await told(as, persona.id, "Is this right?");
    expect(answer.draft).toMatchObject({ name: CONTENT.name, titles: CONTENT.titles });
  });
});
