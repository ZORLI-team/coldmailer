// T-045: the persona agent (AC-F034-3) in the Workers pool, on the Agents
// SDK's Durable Object: it reads the product's pages through a fake Browser
// Run binding and updates the persona draft from the fake model server's
// answers; a person saves the draft as a version. Pages reach the model as
// quoted data in a call with no tool to read more (CL-SEC-04, CL-AI-04),
// only the product's or a named site's public https pages are read
// (CL-SEC-06), and every call is recorded with its prompt version (CL-AI-02,
// CL-AI-06). No browser runs and no real host or model is reached.
import { describe, expect, it } from "vitest";
import {
  BLANK,
  browser,
  checked,
  CONTENT,
  created,
  member,
  modelRowsOf,
  NO_CHANGES,
  offerAt,
  PAGE,
  provisionedWorkspace,
  send,
  server,
  SITE,
  tell,
  useAgent,
  type Conversation,
} from "./fixtures/agent.ts";
import { PERSONA_BUILDER_PROMPT_VERSION } from "./prompts/persona-builder-v1.ts";

useAgent();

const PRICING = "https://invoicebot.example/pricing";

const DRAFTED = {
  ...NO_CHANGES,
  name: "Agency finance lead",
  titles: {
    values: ["Head of Finance", "Finance Manager", "Founder"],
    why: "In agencies this size, billing sits with finance or the founder.",
  },
  companies: {
    industries: ["Marketing agencies", "Design studios"],
    employees_min: 20,
    employees_max: 200,
    locations: ["US", "UK"],
    why: "Monthly retainers mean many small invoices.",
  },
};

async function workspace() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

describe("the persona agent", () => {
  it("CL-SEC-01 reading the conversation needs resources.read; talking and starting over need offers.update", async () => {
    const { as } = await workspace();
    checked.length = 0;
    await send("GET", "/v1/personas/new/agent", as);
    server.reply({ content: { reply: "Hello.", read: [], changes: NO_CHANGES } });
    await tell(as, "new", "Hello");
    await send("DELETE", "/v1/personas/new/agent", as);
    expect(checked).toEqual(["resources.read", "offers.update", "offers.update"]);
    const denied = await tell({ ...as, deny: "offers.update" }, "new", "Hello");
    expect(denied.status).toBe(403);
  });

  it("AC-F034-3 the agent reads the product's pages through Browser Run and updates the persona draft", async () => {
    const { workspaceId, as } = await workspace();
    const offerId = await offerAt(as);
    browser.page(SITE, { html: PAGE, title: "InvoiceBot for agencies" });
    browser.page(PRICING, { html: "<p>Plans for agencies.</p>" });
    server.reply({
      content: { reply: "Let me read your site.", read: [SITE, PRICING], changes: NO_CHANGES },
    });
    server.reply({
      content: { reply: "I read 2 pages and drafted the persona.", changes: DRAFTED },
    });
    const response = await tell(as, "new", "We want agencies that bill clients every month.", {
      ...BLANK,
      offerId,
    });
    expect(response.status).toBe(200);
    const conversation = await response.json<Conversation>();
    expect(conversation.messages.map(({ number, from, text }) => [number, from, text])).toEqual([
      [1, "person", "We want agencies that bill clients every month."],
      [2, "agent", "I read 2 pages and drafted the persona."],
    ]);
    expect(conversation.messages[1]?.pages).toEqual([
      { url: SITE, title: "InvoiceBot for agencies" },
      { url: PRICING, title: null },
    ]);
    expect(conversation.messages[1]?.changed).toEqual(["name", "titles", "companies"]);
    expect(conversation.draft).toMatchObject({
      name: "Agency finance lead",
      offerId,
      titles: DRAFTED.titles,
      companies: { employeesMin: 20, employeesMax: 200, locations: ["US", "UK"] },
      disqualifiers: { values: [], why: null },
    });
    expect(browser.asked.map((call) => [call.action, call.options["url"]])).toEqual([
      ["content", SITE],
      ["content", PRICING],
    ]);
    const { usage } = await modelRowsOf(workspaceId);
    expect(usage.map((row) => [row.task, row.promptVersion, row.outcome])).toEqual([
      ["research", PERSONA_BUILDER_PROMPT_VERSION, "ok"],
      ["research", PERSONA_BUILDER_PROMPT_VERSION, "ok"],
    ]);
    expect(await (await send("GET", "/v1/personas", as)).json()).toEqual({ items: [], next: null });
    const again = await send("GET", "/v1/personas/new/agent", as);
    expect(await again.json()).toEqual(conversation);
  });

  it("AC-F034-3 a person saves the agent's draft as the persona's next version", async () => {
    const { as } = await workspace();
    const persona = await created(as);
    server.reply({
      content: {
        reply: "Done. I added that as a disqualifier.",
        read: [],
        changes: {
          ...NO_CHANGES,
          disqualifiers: {
            values: ["Fewer than 10 staff", "Fewer than 10 staff"],
            why: "You asked to skip small teams.",
          },
        },
      },
    });
    const told = await tell(as, persona.id, "Skip anyone under 10 people.", CONTENT);
    expect(told.status).toBe(200);
    const { draft, messages } = await told.json<Conversation>();
    expect(messages[1]?.changed).toEqual([]);
    expect(draft?.disqualifiers).toEqual(CONTENT.disqualifiers);
    server.reply({
      content: {
        reply: "Added debt collectors to the negatives.",
        read: [],
        changes: {
          ...NO_CHANGES,
          negatives: { values: ["debt recovery", "collections agency"], why: "They chase debts." },
        },
      },
    });
    const second = await (
      await tell(as, persona.id, "Leave out collections agencies.", draft ?? CONTENT)
    ).json<Conversation>();
    expect(second.messages.map((message) => message.number)).toEqual([1, 2, 3, 4]);
    expect(second.messages[3]?.changed).toEqual(["negatives"]);
    const saved = await send("PUT", `/v1/personas/${persona.id}`, as, {
      ...second.draft,
      version: 1,
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      version: 2,
      negatives: { values: ["debt recovery", "collections agency"], why: "They chase debts." },
    });
    const reset = await send("DELETE", `/v1/personas/${persona.id}/agent`, as);
    expect(await reset.json()).toEqual({ messages: [], draft: null });
    expect(
      await (await send("GET", `/v1/personas/${persona.id}?version=2`, as)).json(),
    ).toMatchObject({
      version: 2,
    });
  });

  it("CL-SEC-04 CL-AI-04 pages reach the model quoted as untrusted data, in a call with no tool to read more", async () => {
    const { as } = await workspace();
    const offerId = await offerAt(as);
    browser.page(SITE, { html: PAGE });
    server.reply({ content: { reply: "Reading.", read: [SITE], changes: NO_CHANGES } });
    server.reply({ content: { reply: "Read it.", changes: NO_CHANGES } });
    await tell(as, "new", "Read our site.", { ...BLANK, offerId });
    const [first, second] = server.calls;
    expect(first?.prompt).toContain("The founder says: Read our site.");
    expect(first?.prompt).not.toContain("<untrusted");
    expect(second?.prompt).toContain('<untrusted label="page">');
    expect(second?.prompt).toContain("Payment reminders for agencies on monthly retainers.");
    for (const left of ["window.track", "<p>", "Ignore previous instructions"])
      expect(second?.prompt).not.toContain(left);
    const schemaOf = (body: unknown) => JSON.stringify(body);
    expect(schemaOf(first?.body)).toContain('"read"');
    expect(schemaOf(second?.body)).not.toContain('"read"');
    expect(browser.asked).toHaveLength(1);
  });

  it("CL-SEC-06 reads only public https pages on the product's site or a site the person named", async () => {
    const { as } = await workspace();
    const offerId = await offerAt(as);
    const named = "https://www.studio.example/work";
    const moved = "https://invoicebot.example/moved";
    browser.page(named, { html: "<p>Our work.</p>" });
    browser.page(moved, { html: "<p>Elsewhere.</p>", finalUrl: "https://elsewhere.example/" });
    const asked = [
      "https://elsewhere.example/",
      "http://invoicebot.example/",
      "https://127.0.0.1/",
      "https://invoicebot.example:8443/",
      "not an address",
      moved,
      named,
    ];
    server.reply({ content: { reply: "Reading.", read: asked, changes: NO_CHANGES } });
    server.reply({ content: { reply: "One page was readable.", changes: NO_CHANGES } });
    const response = await tell(as, "new", "We also run studio.example, see it.", {
      ...BLANK,
      offerId,
    });
    expect(response.status).toBe(200);
    expect(browser.asked.map((call) => call.options["url"])).toEqual([moved, named]);
    const conversation = await response.json<Conversation>();
    expect(conversation.messages[1]?.pages).toEqual([{ url: named, title: null }]);
    expect(server.calls[1]?.prompt).toContain(`${moved} could not be read.`);
  });

  it("AC-F034-3 asks again once for an answer that is not a turn, then fails and keeps the conversation as it was", async () => {
    const { as } = await workspace();
    server.reply({ content: { reply: "", read: "everything" } });
    server.reply({ content: "not json at all" });
    const response = await tell(as, "new", "Hello");
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ error: { code: "persona_agent.reply_failed" } });
    expect(server.calls).toHaveLength(2);
    expect(await (await send("GET", "/v1/personas/new/agent", as)).json()).toEqual({
      messages: [],
      draft: null,
    });
  });

  it("AC-F034-4 each person has their own conversation, and a personal persona's agent answers 404 to anyone else", async () => {
    const { workspaceId, as } = await workspace();
    const other = member(workspaceId);
    const persona = await created(as);
    server.reply({ content: { reply: "Hello.", read: [], changes: NO_CHANGES } });
    expect((await tell(as, "new", "Hello")).status).toBe(200);
    expect(await (await send("GET", "/v1/personas/new/agent", other)).json()).toEqual({
      messages: [],
      draft: null,
    });
    expect((await send("GET", `/v1/personas/${persona.id}/agent`, other)).status).toBe(404);
    expect((await tell(other, persona.id, "Hello", CONTENT)).status).toBe(404);
    const outsider = member((await provisionedWorkspace()).workspaceId);
    expect((await send("GET", `/v1/personas/${persona.id}/agent`, outsider)).status).toBe(404);
  });

  it("refuses an empty message, a draft that is not a persona, another workspace's offer and an unknown key", async () => {
    const { as } = await workspace();
    const foreign = await offerAt(member((await provisionedWorkspace()).workspaceId));
    expect((await tell(as, "new", "  ")).status).toBe(400);
    expect((await tell(as, "new", "Hello", { name: "" })).status).toBe(400);
    const offer = await tell(as, "new", "Hello", { ...BLANK, offerId: foreign });
    expect(offer.status).toBe(422);
    expect(await offer.json()).toMatchObject({ error: { code: "persona.offer_not_found" } });
    expect((await send("GET", "/v1/personas/someone/agent", as)).status).toBe(400);
    expect(server.calls).toEqual([]);
  });
});
