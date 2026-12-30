// T-089 (CR-112): an agent sets up and runs outreach over MCP as the
// granting person (offers, personas, sequences, companies, campaigns and
// results), each change answering `app_url`, and nothing it does starts
// email: a campaign it creates stays a draft until a person launches it in
// the app, which get_handoff_link points to. Against the fake BuildBase; fake
// values only, nothing is sent.
import { loadDirectory } from "../../features/company-directory/fixtures/directory.ts";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import {
  answered,
  APP,
  OFFER,
  outreachTeam,
  PERSONA,
  refusal,
  SEQUENCE,
} from "../fixtures/outreach.ts";

const api = useWebhooksApi();

type Team = Awaited<ReturnType<typeof outreachTeam>>;

/** An offer, a persona for it and a sequence, made through the tools. */
async function prepared(t: Team) {
  const tool = (name: string, args: Record<string, unknown>) =>
    answered(api, t.memberToken, name, args);
  const offer = await tool("create_offer", { offer: OFFER });
  expect(offer["app_url"]).toBe(`${APP}/offers/${String(offer["id"])}`);
  const persona = await tool("create_persona", {
    persona: { ...PERSONA, offerId: offer["id"] },
    scope: "shared",
  });
  expect(persona["app_url"]).toBe(`${APP}/personas/${String(persona["id"])}`);
  const sequence = await tool("create_sequence", { sequence: SEQUENCE });
  expect(sequence["app_url"]).toBe(`${APP}/sequences/${String(sequence["id"])}`);
  return { tool, offer, persona, sequence };
}

describe("offers, personas and sequences over MCP", () => {
  it("T-089 creates, reads and saves new versions, each change linking to its screen", async () => {
    const t = await outreachTeam(api);
    const { tool, offer, persona, sequence } = await prepared(t);
    expect((await tool("list_offers", {}))["items"]).toHaveLength(1);
    const read = await tool("get_offer", { offerId: offer["id"] });
    expect(read["name"]).toBe(OFFER.name);
    const saved = await tool("update_offer", {
      offerId: offer["id"],
      version: 1,
      offer: { ...OFFER, oneLiner: "Reminders that stop when clients pay." },
    });
    expect(saved).toMatchObject({ version: 2, app_url: `${APP}/offers/${String(offer["id"])}` });
    const aim = {
      goal: "partner",
      ask: "List us as an integration.",
      inReturn: ["A page about you on our site"],
      notOffered: ["White-label use"],
    };
    const partner = await tool("create_offer", { offer: { ...OFFER, ...aim } });
    expect(await tool("get_offer", { offerId: partner["id"] })).toMatchObject(aim);
    const stale = await callTool(api, t.memberToken, "update_offer", {
      offerId: offer["id"],
      version: 1,
      offer: OFFER,
    });
    expect(refusal(stale).code).toBe("conflict");

    expect(JSON.stringify(await tool("list_personas", {}))).toContain(String(persona["id"]));
    expect((await tool("get_persona", { personaId: persona["id"] }))["name"]).toBe(PERSONA.name);
    const renamed = await tool("update_persona", {
      personaId: persona["id"],
      version: 1,
      persona: { ...PERSONA, name: "Agency founder" },
    });
    expect(renamed).toMatchObject({ version: 2, name: "Agency founder" });
    expect(renamed["app_url"]).toBe(`${APP}/personas/${String(persona["id"])}`);

    expect(JSON.stringify(await tool("list_sequences", {}))).toContain(String(sequence["id"]));
    expect((await tool("get_sequence", { sequenceId: sequence["id"] }))["name"]).toBe(
      SEQUENCE.name,
    );
    const steps = await tool("update_sequence", {
      sequenceId: sequence["id"],
      version: 1,
      sequence: { ...SEQUENCE, name: "Invoices" },
    });
    expect(steps).toMatchObject({
      name: "Invoices",
      app_url: `${APP}/sequences/${String(sequence["id"])}`,
    });

    // The template library is readable.
    expect(await tool("list_persona_templates", {})).toHaveProperty("items");
    expect(await tool("list_sequence_templates", {})).toHaveProperty("items");
  });

  it("T-089 the tools' input is checked as the routes check it", async () => {
    const t = await outreachTeam(api);
    const created = await callTool(api, t.memberToken, "create_offer", {
      offer: { ...OFFER, pricing: { text: null, published: true } },
    });
    expect(refusal(created).code).toBe("invalid_arguments");
  });
});

describe("companies over MCP", () => {
  it("T-089 previews then imports a domain list, linking to the companies", async () => {
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    const rows = { source: "domains", domains: "copperleaf.example\nbrightside.example" };
    const preview = await tool("preview_import", { import: rows });
    expect(preview).toMatchObject({ rows: 2, companies: 2, skipped: [] });
    expect((await tool("list_companies", {}))["items"]).toEqual([]);
    const imported = await tool("import_companies", { import: rows });
    expect(imported).toMatchObject({ companiesAdded: 2, app_url: `${APP}/companies` });
    const companies = (await tool("list_companies", {}))["items"] as { id: string }[];
    expect(companies).toHaveLength(2);
    const company = await tool("get_company", { companyId: companies[0]?.id });
    expect(company["app_url"]).toBe(`${APP}/companies/${String(companies[0]?.id)}`);
    expect((await tool("list_imports", {}))["items"]).toHaveLength(1);
  });
});

describe("finding companies over MCP", () => {
  it("CR-195 goes from words to a kind, to companies, to an import", async () => {
    await loadDirectory();
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    expect(await tool("find_companies", {})).toMatchObject({ countries: [{ code: "US" }] });
    const about = await tool("find_companies", { country: "US", about: "dentist" });
    expect(about).toMatchObject({ kinds: [{ key: "dental_clinic" }], moreKinds: 0 });
    const kinds = ["dental_clinic", "software_development"];
    const found = await tool("find_companies", { country: "US", kinds, region: "NY" });
    expect(found["items"]).toHaveLength(3);
    const sized = await tool("find_companies", { country: "US", kinds, sizes: ["51-200"] });
    expect(sized).toMatchObject({ items: [{ domain: "northwind.example", size: "51-200" }] });
    const picked = { source: "discovery", companies: found["items"] };
    expect(await tool("preview_import", { import: picked })).toMatchObject({ companies: 3 });
    expect(await tool("import_companies", { import: picked })).toMatchObject({ companiesAdded: 3 });
  });
});

describe("campaigns over MCP", () => {
  it("T-089 creates a draft campaign and changes it; it stays a draft until a person launches it in the app", async () => {
    const t = await outreachTeam(api);
    const { tool, persona, sequence } = await prepared(t);
    const campaign = await tool("create_campaign", {
      campaign: { name: "Agencies, spring", personaId: persona["id"], sequenceId: sequence["id"] },
    });
    const id = String(campaign["id"]);
    expect(campaign).toMatchObject({ status: "draft", app_url: `${APP}/campaigns/${id}` });
    expect(campaign["needsPerson"]).toEqual(expect.any(String));
    const changed = await tool("update_campaign", {
      campaignId: id,
      changes: { name: "Agencies, summer" },
    });
    expect(changed).toMatchObject({ name: "Agencies, summer", status: "draft" });
    expect((await tool("list_campaigns", {}))["items"]).toHaveLength(1);
    expect((await tool("get_campaign", { campaignId: id }))["status"]).toBe("draft");

    // Launching is a person's click: the agent gets the screen and what is missing.
    const handoff = await tool("get_handoff_link", { action: "launch_campaign", campaignId: id });
    expect(handoff).toMatchObject({
      app_url: `${APP}/campaigns/${id}`,
      campaign: { id, status: "draft", ready: false },
    });
    expect((await tool("get_campaign", { campaignId: id }))["status"]).toBe("draft");

    // A draft cannot be paused; it can be archived, which stops it for good.
    const pause = await callTool(api, t.memberToken, "pause_campaign", { campaignId: id });
    expect(refusal(pause).code).toBe("conflict");
    const archived = await tool("archive_campaign", { campaignId: id });
    expect(archived).toMatchObject({ status: "archived", app_url: `${APP}/campaigns/${id}` });

    const results = await tool("get_results", { campaignId: id, days: 7 });
    expect(results).toMatchObject({ campaignId: id, totals: { sent: 0 } });
    expect(results["app_url"]).toBe(`${APP}/results?campaign=${id}&days=7`);
  });

  it("T-089 get_handoff_link points at the review queue and at a thread's reply", async () => {
    const t = await outreachTeam(api);
    const tool = (name: string, args: Record<string, unknown>) =>
      answered(api, t.memberToken, name, args);
    const review = await tool("get_handoff_link", { action: "review_contacts" });
    expect(review["app_url"]).toBe(`${APP}/review`);
    expect(typeof review["needsPerson"]).toBe("string");
    const missing = await callTool(api, t.memberToken, "get_handoff_link", {
      action: "approve_reply",
    });
    expect(refusal(missing).code).toBe("bad_request");
  });
});
