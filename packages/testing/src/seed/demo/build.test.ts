import { isId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { buildDemoData, DEMO_SENDER } from "./build.ts";

describe("buildDemoData", () => {
  it("T-071 holds the running example: InvoiceBot, the agency persona, companies, contacts and threads", () => {
    const data = buildDemoData();
    expect(data.offer.name).toBe("InvoiceBot");
    expect(data.persona).toMatchObject({
      name: "Agency finance lead",
      version: 3,
      offerId: data.offer.id,
    });
    expect(data.persona.titles).toContain("Head of Finance");
    expect(data.companies.map((company) => company.name)).toEqual(
      expect.arrayContaining(["Copperleaf Digital", "Northwind Studio", "Lumen Works"]),
    );
    const northwind = data.companies.find((company) => company.name === "Northwind Studio");
    expect(northwind?.fit).toBe(82);
    expect(northwind?.evidence.map((each) => each.quote)).toContain("we invoice through Xero");
    const priya = data.contacts.find((contact) => contact.name === "Priya Raman");
    const thread = data.threads.find((each) => each.contactId === priya?.id);
    expect(thread?.intent).toBe("interested");
    expect(thread?.messages[1]?.body).toContain("Does InvoiceBot work with QuickBooks Online?");
  });

  it("T-071 gives the same data, ids included, on every run", () => {
    expect(buildDemoData()).toEqual(buildDemoData());
  });

  it("T-071 uses registered id prefixes, each id once", () => {
    const data = buildDemoData();
    const ids = [
      data.offer.id,
      data.persona.id,
      ...data.companies.map((each) => each.id),
      ...data.contacts.map((each) => each.id),
      ...data.threads.flatMap((each) => [each.id, ...each.messages.map((message) => message.id)]),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    expect(isId(data.offer.id, "ofr")).toBe(true);
    expect(isId(data.persona.id, "prs")).toBe(true);
    expect(data.companies.every((each) => isId(each.id, "co"))).toBe(true);
    expect(data.contacts.every((each) => isId(each.id, "ct"))).toBe(true);
    expect(data.threads.every((each) => isId(each.id, "thr"))).toBe(true);
    expect(data.threads.every((each) => each.messages.every((m) => isId(m.id, "msg")))).toBe(true);
  });

  it("T-071 links every contact to a company and every thread to its contact's company", () => {
    const data = buildDemoData();
    const companies = new Set(data.companies.map((company) => company.id));
    expect(data.contacts.every((contact) => companies.has(contact.companyId))).toBe(true);
    for (const thread of data.threads) {
      const contact = data.contacts.find((each) => each.id === thread.contactId);
      expect(contact?.companyId).toBe(thread.companyId);
      expect(thread.messages.map((message) => message.direction)).toEqual(["outbound", "inbound"]);
      expect(thread.messages[0]?.to.email).toBe(contact?.email);
      expect(thread.messages[1]?.from.email).toBe(contact?.email);
    }
  });

  it("T-071 has a reply for every triage intent the inbox shows", () => {
    const intents = buildDemoData().threads.map((thread) => thread.intent);
    expect(new Set(intents)).toEqual(
      new Set(["interested", "question", "referral", "not_now", "out_of_office"]),
    );
  });

  it("T-071 puts every prospect on a reserved .example domain, so nothing seeded reaches a real person", () => {
    const data = buildDemoData();
    const addresses = [
      ...data.contacts.map((contact) => contact.email),
      ...data.threads.flatMap((thread) =>
        thread.messages.flatMap((m) => [m.from.email, m.to.email]),
      ),
    ].filter((address) => address !== DEMO_SENDER.email);
    expect(addresses.every((address) => address.endsWith(".example"))).toBe(true);
    const urls = [
      data.offer.productUrl,
      ...data.companies.flatMap((company) => company.evidence.map((each) => each.url)),
    ];
    expect(urls.every((url) => new URL(url).hostname.endsWith(".example"))).toBe(true);
  });

  it("T-071 sends the demo mail from the given person and signs with their first name", () => {
    const sender = { name: "Sam Patel", email: "sam@brightside.example" };
    const data = buildDemoData({ sender });
    expect(data.sender).toEqual(sender);
    for (const thread of data.threads) {
      expect(thread.messages[0]?.from).toEqual(sender);
      expect(thread.messages[0]?.body.endsWith("\n\nSam")).toBe(true);
    }
    expect(buildDemoData().threads[0]?.messages[0]?.body.endsWith("\n\nFran")).toBe(true);
  });
});
