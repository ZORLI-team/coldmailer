// T-043: the offer agent (AC-F033-2) in the Workers pool: it reads the
// product page from a fake site and drafts the offer with the fake model
// server; nothing is saved until a person saves it. The page is quoted as
// untrusted data (CL-SEC-04, CL-AI-04), only public https addresses are
// read (CL-SEC-06), and the call is recorded with its prompt version
// (CL-AI-02, CL-AI-06). No real host or model is reached.
import { describe, expect, it } from "vitest";
import {
  CONTENT,
  member,
  modelRowsOf,
  provisionedWorkspace,
  PRODUCT_URL,
  send,
  server,
  site,
  useOffers,
} from "./fixtures/offers.ts";
import { OFFER_DRAFT_PROMPT_VERSION } from "./prompts/offer-draft-v1.ts";

useOffers();

const DRAFTED = {
  name: "InvoiceBot",
  one_liner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
  value_props: ["Stops reminders the moment a client pays", "Works with QuickBooks Online", ""],
  proof_points: [],
  pricing_text: null,
  pricing_published: true,
};

async function asked() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

describe("drafting an offer from the product page", () => {
  it("AC-F033-2 the agent drafts an offer from the product URL; a person saves it", async () => {
    const { workspaceId, as } = await asked();
    site.html(PRODUCT_URL);
    server.reply({ content: DRAFTED });
    const response = await send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    expect(response.status).toBe(200);
    const drafted = await response.json<{ offer: typeof CONTENT; page: object }>();
    expect(drafted).toEqual({
      offer: {
        name: "InvoiceBot",
        oneLiner: DRAFTED.one_liner,
        productUrl: PRODUCT_URL,
        valueProps: ["Stops reminders the moment a client pays", "Works with QuickBooks Online"],
        proofPoints: [],
        pricing: { text: null, published: false },
      },
      page: { url: PRODUCT_URL, title: "InvoiceBot: payment reminders" },
    });
    expect(await (await send("GET", "/v1/offers", as)).json()).toEqual({ items: [], next: null });

    const saved = await send("POST", "/v1/offers", as, drafted.offer);
    expect(saved.status).toBe(201);
    expect(await saved.json()).toMatchObject({ version: 1, valueProps: drafted.offer.valueProps });
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => [row.task, row.promptVersion, row.outcome])).toEqual([
      ["research", OFFER_DRAFT_PROMPT_VERSION, "ok"],
    ]);
  });

  it("CL-SEC-04 the page reaches the model as quoted data, without scripts, styles or markup", async () => {
    const { as } = await asked();
    site.html(PRODUCT_URL);
    server.reply({ content: DRAFTED });
    await send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    const prompt = server.calls[0]?.prompt ?? "";
    expect(prompt).toContain('<untrusted label="product page">');
    expect(prompt).toContain("Sends payment reminders & stops them when an invoice is paid.");
    expect(prompt).toContain("Description: Reminders that stop when clients pay.");
    for (const left of ["window.track", "color: red", "<p>", "Ignore previous instructions"])
      expect(prompt).not.toContain(left);
    expect(site.asked[0]?.init).toMatchObject({ method: "GET", redirect: "manual" });
  });

  it("CL-SEC-06 reads only public https addresses, and checks every redirect the same way", async () => {
    const { as } = await asked();
    for (const productUrl of [
      "http://invoicebot.example",
      "https://localhost/",
      "https://10.0.0.8/",
      "https://[::1]/",
      "https://intranet/",
      "https://billing.internal/",
      "https://user:secret@invoicebot.example/",
      "https://invoicebot.example:8443/",
    ])
      expect((await send("POST", "/v1/offers/draft", as, { productUrl })).status).toBe(400);
    expect(site.asked).toEqual([]);

    const redirect = (to: string) => () =>
      new Response(null, { status: 302, headers: { Location: to } });
    site.answer(PRODUCT_URL, redirect("https://metadata.internal/latest"));
    const refused = await send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ error: { code: "offer.address_refused" } });
    expect(site.asked.map((each) => each.url)).toEqual([PRODUCT_URL]);

    site.answer(PRODUCT_URL, redirect("/home"));
    site.html("https://invoicebot.example/home");
    server.reply({ content: DRAFTED });
    const followed = await send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    expect(await followed.json()).toMatchObject({
      offer: { productUrl: "https://invoicebot.example/home" },
    });
    expect(server.calls).toHaveLength(1);
  });

  it("says so when the page cannot be read: an error status, not a web page, too many redirects", async () => {
    const { as } = await asked();
    const draft = () => send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    for (const answer of [
      () => new Response("Gone", { status: 410 }),
      () => new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } }),
      () => new Response(null, { status: 301, headers: { Location: PRODUCT_URL } }),
    ]) {
      site.answer(PRODUCT_URL, answer);
      const response = await draft();
      expect(response.status).toBe(422);
      expect(await response.json()).toMatchObject({ error: { code: "offer.page_unreachable" } });
    }
    site.answer(PRODUCT_URL, () => {
      throw new TypeError("connection refused");
    });
    expect((await draft()).status).toBe(422);
    expect(server.calls).toEqual([]);
  });

  it("CL-AI-03 an answer that is not an offer is asked again once, then the draft fails and nothing is saved", async () => {
    const { workspaceId, as } = await asked();
    site.html(PRODUCT_URL);
    server.reply({ content: { name: "" }, times: 2 });
    const response = await send("POST", "/v1/offers/draft", as, { productUrl: PRODUCT_URL });
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "offer.draft_failed" } });
    expect(server.calls).toHaveLength(2);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage).toHaveLength(2);
    expect(await (await send("GET", "/v1/offers", as)).json()).toEqual({ items: [], next: null });
  });
});
