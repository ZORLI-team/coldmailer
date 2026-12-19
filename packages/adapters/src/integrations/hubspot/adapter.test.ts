// T-062: the HubSpot CRM adapter (AC-F048-4), against a fake HubSpot; nothing reaches HubSpot.
import { CRM_PAGE_SIZE } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { contactProperties } from "./adapter.ts";
import { CRM_ERRORS } from "./errors.ts";
import {
  createFakeHubSpot,
  FAKE_HUBSPOT_TOKEN,
  type FakeHubSpot,
  type FakeHubSpotFailure,
} from "./fixtures/index.ts";
import { HUBSPOT_TOKEN_SECRET } from "./manifest.ts";
import type { InterestedReply } from "./types.ts";

const WRONG_TOKEN = "pat-na1-wrong000-0000-0000-0000-000000000000";

const build = (fake: FakeHubSpot, config: unknown = {}, apiKey = FAKE_HUBSPOT_TOKEN) =>
  adapterRegistry.create("crm", "hubspot", { config, apiKey, fetch: fake.fetch });

const reply: InterestedReply = {
  company: { domain: "acme.example", name: "Acme" },
  contact: {
    email: "dana@acme.example",
    name: "Dana Lee Smith",
    firstName: "Dana",
    title: "Head of Finance",
  },
  dealName: "Acme: interested reply",
};

async function failureOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
  } catch (error) {
    if (!(error instanceof AppError)) return "not an AppError";
    const shown = `${error.message} ${JSON.stringify(error.toJSON())}`;
    expect(shown).not.toContain(FAKE_HUBSPOT_TOKEN);
    expect(shown).not.toContain(WRONG_TOKEN);
    return error.code;
  }
  return null;
}

describe("the HubSpot CRM adapter", () => {
  it("AC-F048-4 is an optional crm adapter, read from the workspace's own token, that never carries mail", () => {
    expect(adapterRegistry.find("hubspot")).toMatchObject({
      kind: "crm",
      provider: "hubspot",
      secrets: [HUBSPOT_TOKEN_SECRET],
      allowedFor: ["crm"],
    });
    expect(adapterRegistry.list("crm").map((entry) => entry.id)).toEqual(["hubspot"]);
    expect(adapterRegistry.find("hubspot")?.scopes).toContain("crm.objects.deals.write");
  });

  it("AC-F048-4 syncs the company, the contact and one deal of an interested reply, linked together", async () => {
    const fake = createFakeHubSpot();
    const result = await build(fake).syncInterested(reply);
    expect(fake.records.companies).toEqual([
      { id: result.companyId, properties: { domain: "acme.example", name: "Acme" } },
    ]);
    expect(fake.records.contacts).toEqual([
      {
        id: result.contactId,
        properties: {
          email: "dana@acme.example",
          firstname: "Dana",
          lastname: "Lee Smith",
          jobtitle: "Head of Finance",
        },
      },
    ]);
    expect(fake.records.deals).toEqual([
      {
        id: result.dealId,
        properties: {
          dealname: "Acme: interested reply",
          pipeline: "default",
          dealstage: "appointmentscheduled",
        },
      },
    ]);
    expect(result.dealCreated).toBe(true);
    const contactId = result.contactId ?? "";
    expect(fake.linked("contacts", contactId, "companies")).toEqual([result.companyId]);
    expect(fake.linked("deals", result.dealId, "contacts")).toEqual([contactId]);
    expect(fake.linked("deals", result.dealId, "companies")).toEqual([result.companyId]);
    expect(fake.requested.every((call) => call.includes("/crm/"))).toBe(true);
  });

  it("AC-F048-4 a repeated sync adds nothing, and records HubSpot holds are found, never changed", async () => {
    const fake = createFakeHubSpot();
    const companyId = fake.add("companies", { domain: "acme.example", name: "ACME Holdings" });
    const contactId = fake.add("contacts", { email: "dana@acme.example", firstname: "D." });
    const adapter = build(fake, { pipeline: "sales", dealStage: "qualified" });
    const first = await adapter.syncInterested(reply);
    const again = await adapter.syncInterested(reply);
    expect(first).toMatchObject({ companyId, contactId, dealCreated: true });
    expect(again).toEqual({ ...first, dealCreated: false });
    expect(fake.records.companies).toEqual([
      { id: companyId, properties: { domain: "acme.example", name: "ACME Holdings" } },
    ]);
    expect(fake.records.contacts[0]?.properties).toEqual({
      email: "dana@acme.example",
      firstname: "D.",
    });
    expect(fake.records.deals.map((deal) => deal.properties)).toEqual([
      { dealname: "Acme: interested reply", pipeline: "sales", dealstage: "qualified" },
    ]);
  });

  it("CR-139 a company synced before is used by its id, so a lagging search adds no second one", async () => {
    const fake = createFakeHubSpot();
    fake.searchLags = true;
    const adapter = build(fake);
    const first = await adapter.syncInterested({ ...reply, contact: null });
    const again = await adapter.syncInterested({
      ...reply,
      contact: null,
      known: { companyId: first.companyId },
    });
    expect(again).toMatchObject({ companyId: first.companyId, dealCreated: false });
    expect(fake.records.companies).toHaveLength(1);
    // One HubSpot no longer has (deleted or merged) is found or created again.
    fake.searchLags = false;
    const gone = await adapter.syncInterested({
      ...reply,
      contact: null,
      known: { companyId: "1" },
    });
    expect(gone.companyId).toBe(first.companyId);
  });

  it("AC-F048-4 without a known contact, the company gets the deal; a lost race for a contact finds it", async () => {
    const fake = createFakeHubSpot();
    const adapter = build(fake);
    const result = await adapter.syncInterested({
      company: { domain: "solo.example", name: null },
      contact: null,
      dealName: "solo.example: interested reply",
    });
    expect(result.contactId).toBeNull();
    expect(fake.records.companies[0]?.properties).toEqual({ domain: "solo.example" });
    expect(fake.linked("deals", result.dealId, "companies")).toEqual([result.companyId]);
    expect((await adapter.syncInterested(reply)).dealCreated).toBe(true);
    fake.raceNextContact = true;
    const raced = await adapter.syncInterested({
      ...reply,
      contact: { email: "lee@acme.example", name: null, firstName: null, title: null },
    });
    expect(fake.records.contacts.filter((each) => each.id === raced.contactId)).toHaveLength(1);
    expect(raced.dealCreated).toBe(true);
  });

  it("AC-F048-4 names the do-not-contact domains of opportunities and customers, page by page, at most the max", async () => {
    const fake = createFakeHubSpot();
    const count = CRM_PAGE_SIZE + 3;
    for (let i = 0; i < count; i += 1)
      fake.add("companies", { domain: `https://www.c${i}.example/`, lifecyclestage: "customer" });
    fake.add("companies", { domain: "lead.example", lifecyclestage: "lead" });
    fake.add("companies", { domain: "opp.example", lifecyclestage: "opportunity" });
    fake.add("companies", { domain: "not a domain", lifecyclestage: "evangelist" });
    const adapter = build(fake);
    const all = await adapter.doNotContactDomains(count + 10);
    expect(all).toHaveLength(count + 1);
    expect(all).toContain("c0.example");
    expect(all).toContain("opp.example");
    expect(all).not.toContain("lead.example");
    expect(fake.requested.filter((call) => call.endsWith("/companies/search"))).toHaveLength(2);
    expect(await adapter.doNotContactDomains(2)).toEqual(["c0.example", "c1.example"]);
  });

  it("AC-F048-4 a refused token or scope, a busy, silent or failing HubSpot and an unreadable answer become crm codes, without the token", async () => {
    const cases: [FakeHubSpotFailure | "offline", string][] = [
      ["forbidden", CRM_ERRORS.keyRefused.code],
      ["rate_limited", CRM_ERRORS.unavailable.code],
      ["unavailable", CRM_ERRORS.unavailable.code],
      ["offline", CRM_ERRORS.unavailable.code],
      ["rejected", CRM_ERRORS.badAnswer.code],
      ["garbled", CRM_ERRORS.badAnswer.code],
    ];
    for (const [failure, code] of cases) {
      const fake = createFakeHubSpot();
      if (failure === "offline") fake.offline = true;
      else fake.failures.push(failure);
      expect(await failureOf(() => build(fake).syncInterested(reply))).toBe(code);
    }
    const fake = createFakeHubSpot();
    expect(await failureOf(() => build(fake, {}, WRONG_TOKEN).doNotContactDomains(5))).toBe(
      CRM_ERRORS.keyRefused.code,
    );
    expect(fake.records.deals).toEqual([]);
  });

  it("T-062 a new contact gets only the names and title known", () => {
    expect(
      contactProperties({ email: "a@b.example", name: null, firstName: null, title: null }),
    ).toEqual({ email: "a@b.example" });
    expect(
      contactProperties({ email: "a@b.example", name: "Sam", firstName: null, title: "CEO" }),
    ).toEqual({ email: "a@b.example", firstname: "Sam", jobtitle: "CEO" });
    expect(
      contactProperties({
        email: "a@b.example",
        name: "Ms Sam Ray",
        firstName: "Sam",
        title: null,
      }),
    ).toEqual({ email: "a@b.example", firstname: "Sam" });
  });

  it("T-062 refuses settings it does not know", () => {
    expect(() => build(createFakeHubSpot(), { pipeline: "" })).toThrow(AppError);
  });
});
