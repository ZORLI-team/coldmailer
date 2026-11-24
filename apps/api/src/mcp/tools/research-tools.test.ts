// CR-121: an agent asks over MCP to research the rest of the workspace's
// companies for a persona, as the granting person, and reads how it goes.
// The answer links to the persona's screen; a second request while one runs
// is refused; nothing is sent. Against the fake BuildBase; fake values only.
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, OFFER, outreachTeam, PERSONA, refusal } from "../fixtures/outreach.ts";

const api = useWebhooksApi();

describe("research over MCP", () => {
  it("CR-121 research_companies queues the waiting companies for a persona; get_persona_research shows the request", async () => {
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    const offer = await tool("create_offer", { offer: OFFER });
    const persona = await tool("create_persona", {
      persona: { ...PERSONA, offerId: offer["id"] },
      scope: "shared",
    });
    const personaId = String(persona["id"]);
    await tool("import_companies", {
      import: { source: "domains", domains: "copperleaf.example\nbrightside.example" },
    });
    const before = await tool("get_persona_research", { personaId });
    expect(before).toMatchObject({ waiting: 2, batch: null });

    const asked = await tool("research_companies", { personaId });
    expect(asked).toMatchObject({
      app_url: `${APP}/personas/${personaId}`,
      batch: { status: "running", counts: { queued: 2, skipped: 0 } },
    });
    const read = await tool("get_persona_research", { personaId });
    expect(read).toMatchObject({ batch: { status: "running" } });

    const again = await callTool(api, t.memberToken, "research_companies", { personaId });
    expect(refusal(again)).toMatchObject({
      code: "conflict",
      details: { code: "research_batch.running" },
    });
  });
});
