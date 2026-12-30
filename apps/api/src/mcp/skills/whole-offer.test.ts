// CR-254: before an outside agent looks at any company, the research guide
// gives it all that is saved about the persona's offer, also in a workspace
// with more offers and personas than one skill holds. Fake values only.
import { MCP_SKILL_ITEMS_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { answered, OFFER, outreachTeam, PERSONA } from "../fixtures/outreach.ts";
import { DENTAL_OFFER, DENTAL_PERSONA, saved } from "../fixtures/skills.ts";

const api = useWebhooksApi();

async function fileOf(token: string, personaId: string): Promise<string> {
  const guide = await answered(api, token, "get_research_guide", { personaId });
  const [file] = guide["files"] as { text: string }[];
  return file?.text ?? "";
}

describe("the whole offer in the research guide", () => {
  it("CR-254 a persona's file has its offer, answers and price rule, past the newest ones too", async () => {
    const t = await outreachTeam(api);
    const { offerId, personaId } = await saved(
      api,
      t.ownerToken,
      {
        ...DENTAL_OFFER,
        goal: "partner",
        ask: "List us as an integration.",
        notOffered: ["White-label use"],
      },
      DENTAL_PERSONA,
    );
    await answered(api, t.ownerToken, "manage_offer_answers", {
      action: "add",
      id: offerId,
      body: { question: "Do you text patients?", answer: "Yes, from your own number." },
    });
    for (let at = 0; at < MCP_SKILL_ITEMS_MAX; at += 1)
      await saved(api, t.ownerToken, { ...OFFER, name: `Other ${String(at)}` }, PERSONA);

    const file = await fileOf(t.ownerToken, personaId);
    for (const words of [
      "- Name: ChairFill",
      "List us as an integration.",
      "White-label use",
      "- Do you text patients? Yes, from your own number.",
      "- Price: not published",
      "- Why it matters to them:",
    ])
      expect(file).toContain(words);
    expect(file).not.toContain("Secret floor");
  });

  it("CR-254 a published price is told; a persona without an offer says so", async () => {
    const t = await outreachTeam(api);
    const priced = { ...OFFER, pricing: { text: "From 40 a month", published: true } };
    const { personaId } = await saved(api, t.ownerToken, priced, PERSONA);
    expect(await fileOf(t.ownerToken, personaId)).toContain("- Price: From 40 a month");
    const alone = await answered(api, t.ownerToken, "create_persona", { persona: PERSONA });
    expect(await fileOf(t.ownerToken, String(alone["id"]))).toContain(
      "Do not guess what is offered",
    );
  });
});
