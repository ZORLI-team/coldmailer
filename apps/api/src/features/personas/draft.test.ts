// CR-151: a first persona drafted from an offer, in the Workers pool with
// the fake model server. Nothing is saved until a person saves it; the
// offer is quoted as untrusted data (CL-AI-04), the answer is checked and
// asked again once (CL-AI-03), and the call is recorded with its prompt
// version (CL-AI-02). No real model is reached.
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import {
  CONTENT as OFFER,
  member,
  modelRowsOf,
  provisionedWorkspace,
  send,
  server,
  useOffers,
} from "../offers/fixtures/offers.ts";
import { PERSONA_DRAFT_PROMPT_VERSION } from "./prompts/persona-draft-v1.ts";

useOffers();

const offer = {
  name: OFFER.name,
  oneLiner: OFFER.oneLiner,
  valueProps: OFFER.valueProps,
  proofPoints: OFFER.proofPoints,
};
const list = (...values: string[]) => ({ values, why: "The offer says so." });
const ANSWER = {
  name: "Agency finance lead",
  titles: list("Head of Finance", ""),
  seniority: list("head", "founder", "head"),
  companies: {
    industries: ["Marketing agencies"],
    employees_min: 200,
    employees_max: 20,
    locations: [],
    why: "",
  },
  signals: list("Hiring for billing"),
  keywords: list("monthly retainer"),
  pains: list("Chasing late invoices by hand"),
  disqualifiers: list(),
};

async function asked() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

describe("drafting a persona from an offer", () => {
  it("CR-151 CL-AI-02 drafts a persona a person can save as it is; nothing is saved before", async () => {
    const { workspaceId, as } = await asked();
    server.reply({ content: ANSWER });
    const response = await send("POST", "/v1/personas/draft", as, { offer });
    expect(response.status).toBe(200);
    const { persona } = await response.json<{ persona: Record<string, unknown> }>();
    expect(persona).toMatchObject({
      name: "Agency finance lead",
      offerId: null,
      titles: { values: ["Head of Finance"], why: "The offer says so." },
      seniority: { values: ["head", "founder"] },
      companies: { employeesMin: 20, employeesMax: 200, locations: [], why: null },
      research: { maxPages: RESEARCH_MAX_PAGES, fitThreshold: FIT_THRESHOLD_DEFAULT },
    });
    expect(await (await send("GET", "/v1/personas", as)).json()).toEqual({ items: [], next: null });
    expect((await send("POST", "/v1/personas", as, persona)).status).toBe(201);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => [row.task, row.promptVersion, row.outcome])).toEqual([
      ["research", PERSONA_DRAFT_PROMPT_VERSION, "ok"],
    ]);
  });

  it("CR-151 CL-AI-04 the offer reaches the model as quoted data", async () => {
    const { as } = await asked();
    server.reply({ content: ANSWER });
    await send("POST", "/v1/personas/draft", as, { offer });
    const prompt = server.calls[0]?.prompt ?? "";
    expect(prompt).toContain('<untrusted label="offer">');
    expect(prompt).toContain(offer.oneLiner);
  });

  it("CR-151 CL-AI-03 an answer with nobody to write to is asked again once, then the draft fails", async () => {
    const { as } = await asked();
    server.reply({ content: { ...ANSWER, titles: list("") }, times: 2 });
    const response = await send("POST", "/v1/personas/draft", as, { offer });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "persona.draft_failed" } });
    expect(server.calls).toHaveLength(2);
  });

  it("CR-151 an offer without a name is refused before any model is asked", async () => {
    const { as } = await asked();
    const refused = await send("POST", "/v1/personas/draft", as, { offer: { ...offer, name: "" } });
    expect(refused.status).toBe(400);
    expect(server.calls).toEqual([]);
  });
});
