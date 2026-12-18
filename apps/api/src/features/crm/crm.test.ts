// T-062: the optional HubSpot sync (AC-F048-4) in the Workers pool, with a fake
// HubSpot in place of the network. Nothing is synced or imported until the
// workspace has saved its own token and also turned HubSpot on in the crm
// settings. Then an interested reply's company, contact and one deal reach
// HubSpot, and its opportunity and customer domains can be imported as do-not-contact.
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { FAKE_HUBSPOT_TOKEN } from "@ce/adapters/integrations/hubspot/fixtures";
import { crmRecords, dncDomains } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  checked,
  db,
  HUBSPOT_DEFAULTS,
  member,
  prospect,
  provisionedWorkspace,
  send,
  setCrm,
  synced,
  triaged,
  useFakeHubSpot,
  useMailboxesApi,
  type As,
} from "./fixtures/crm.ts";

useMailboxesApi();
const hubspot = useFakeHubSpot();

const KEY = "/v1/crm/hubspot/key";
const DNC = "/v1/crm/hubspot/do-not-contact/import";

async function turnedOn(as: As, hubspotSettings = HUBSPOT_DEFAULTS) {
  expect((await send("PUT", KEY, as, { key: FAKE_HUBSPOT_TOKEN })).status).toBe(200);
  await setCrm(as, { enabled: ["hubspot"], hubspot: hubspotSettings });
}

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

describe("the optional CRM sync", () => {
  it("CL-SEC-01 CRMs need settings.read, keys settings.update and a recent sign-in, imports campaigns.launch", async () => {
    const { as } = await setUp();
    checked.length = 0;
    expect((await send("GET", "/v1/crm", as)).status).toBe(200);
    expect(checked).toContain("settings.read");
    expect((await send("GET", "/v1/crm", { ...as, deny: "settings.read" })).status).toBe(403);
    const noUpdate = { ...as, deny: "settings.update" as const };
    expect((await send("PUT", KEY, noUpdate, { key: FAKE_HUBSPOT_TOKEN })).status).toBe(403);
    expect((await send("DELETE", KEY, noUpdate)).status).toBe(403);
    expect(
      (await send("PUT", KEY, { ...as, stale: true }, { key: FAKE_HUBSPOT_TOKEN })).status,
    ).toBe(403);
    expect((await send("POST", DNC, { ...as, deny: "campaigns.launch" })).status).toBe(403);
    expect(hubspot.current.requested).toEqual([]);
  });

  it("AC-F048-4 HubSpot is off by default: an interested reply asks nothing of it and imports are refused", async () => {
    const { workspaceId, as } = await setUp();
    expect(await (await send("GET", "/v1/crm", as)).json()).toEqual({
      items: [{ provider: "hubspot", name: "HubSpot", enabled: false, key: null, ready: false }],
    });
    expect((await synced(triaged(workspaceId, await prospect(workspaceId)))).kind).toBe(
      "processed",
    );
    const refused = await send("POST", DNC, as);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: { code: "crm.not_enabled", details: { missing: "enabled" } },
    });
    expect(hubspot.current.requested).toEqual([]);
  });

  it("AC-F048-4 a token alone, or being turned on alone, is not enough", async () => {
    const keyOnly = await setUp();
    expect((await send("PUT", KEY, keyOnly.as, { key: FAKE_HUBSPOT_TOKEN })).status).toBe(200);
    await synced(triaged(keyOnly.workspaceId, await prospect(keyOnly.workspaceId)));
    const onOnly = await setUp();
    await setCrm(onOnly.as, { enabled: ["hubspot"] });
    await synced(triaged(onOnly.workspaceId, await prospect(onOnly.workspaceId)));
    expect(await (await send("POST", DNC, onOnly.as)).json()).toMatchObject({
      error: { code: "crm.not_enabled", details: { missing: "key" } },
    });
    expect(hubspot.current.requested).toEqual([]);
  });

  it("AC-F048-4 turned on with the workspace's token, an interested reply syncs its company, contact and one deal", async () => {
    const { workspaceId, as } = await setUp();
    const saved = await send("PUT", KEY, as, { key: FAKE_HUBSPOT_TOKEN });
    const body = await saved.text();
    expect(body).not.toContain(FAKE_HUBSPOT_TOKEN);
    await setCrm(as, { enabled: ["hubspot"], hubspot: { pipeline: "sales", dealStage: "new" } });
    const state = await (await send("GET", "/v1/crm", as)).json<{ items: { key: string }[] }>();
    expect(state).toMatchObject({ items: [{ enabled: true, ready: true }] });
    expect(state.items[0]?.key).toMatch(/0000$/);
    const ids = await prospect(workspaceId);
    expect((await synced(triaged(workspaceId, ids))).kind).toBe("processed");
    const fake = hubspot.current;
    expect(fake.records.companies.map((each) => each.properties)).toEqual([
      { domain: "acme.example", name: "Acme" },
    ]);
    expect(fake.records.contacts.map((each) => each.properties)).toEqual([
      {
        email: "dana@acme.example",
        firstname: "Dana",
        lastname: "Lee",
        jobtitle: "Head of Finance",
      },
    ]);
    expect(fake.records.deals.map((each) => each.properties)).toEqual([
      { dealname: "Acme: interested reply", pipeline: "sales", dealstage: "new" },
    ]);
    const dealId = fake.records.deals[0]?.id ?? "";
    expect(fake.linked("deals", dealId, "contacts")).toEqual([fake.records.contacts[0]?.id]);
    expect(JSON.stringify(fake.bodies)).not.toMatch(/subject|summary|body/i);
    // A meeting request from the same person, and a redelivered event, add nothing.
    const again = triaged(workspaceId, ids, "meeting_request");
    expect((await synced(again)).kind).toBe("processed");
    expect((await synced(again)).kind).toBe("skipped");
    expect(fake.records.deals).toHaveLength(1);
    expect(fake.records.companies).toHaveLength(1);
  });

  it("CR-139 the company's HubSpot ids are kept, so a lagging search adds no second company", async () => {
    const { workspaceId, as } = await setUp();
    await turnedOn(as);
    const ids = await prospect(workspaceId);
    const fake = hubspot.current;
    fake.searchLags = true;
    expect((await synced(triaged(workspaceId, ids))).kind).toBe("processed");
    const [kept] = await db().forWorkspace(workspaceId).select(crmRecords);
    expect(kept).toMatchObject({
      provider: "hubspot",
      companyId: ids.companyId,
      remoteCompanyId: fake.records.companies[0]?.id,
      remoteDealId: fake.records.deals[0]?.id,
    });
    const fromCompany = { contactId: null, companyId: ids.companyId };
    expect((await synced(triaged(workspaceId, fromCompany, "meeting_request"))).kind).toBe(
      "processed",
    );
    expect(fake.records.companies).toHaveLength(1);
    expect(fake.records.deals).toHaveLength(1);
  });

  it("AC-F048-4 only interested replies and meeting requests from a known company are synced", async () => {
    const { workspaceId, as } = await setUp();
    await turnedOn(as);
    const ids = await prospect(workspaceId);
    for (const intent of ["not_interested", "question", "out_of_office", "unsubscribe"])
      await synced(triaged(workspaceId, ids, intent));
    await synced(triaged(workspaceId, { contactId: null, companyId: null }));
    expect(hubspot.current.requested).toEqual([]);
    const noAddress = await prospect(workspaceId, { email: null, domain: "solo.example" });
    await synced(triaged(workspaceId, { contactId: noAddress.contactId, companyId: null }));
    expect(hubspot.current.records.contacts).toEqual([]);
    expect(hubspot.current.records.deals).toHaveLength(1);
  });

  it("AC-F048-4 a busy HubSpot retries the event; a refused token dead-letters it for a person to see", async () => {
    const { workspaceId, as } = await setUp();
    await turnedOn(as);
    const ids = await prospect(workspaceId);
    hubspot.current.failures.push("rate_limited");
    expect((await synced(triaged(workspaceId, ids))).kind).toBe("retry");
    hubspot.current.failures.push("unauthorized");
    expect((await synced(triaged(workspaceId, ids))).kind).toBe("dead_lettered");
    expect(hubspot.current.records.deals).toEqual([]);
  });

  it("AC-F048-4 HubSpot's opportunity and customer domains are imported as do-not-contact, once", async () => {
    const { workspaceId, as } = await setUp();
    await turnedOn(as);
    hubspot.current.add("companies", { domain: "www.client.example", lifecyclestage: "customer" });
    hubspot.current.add("companies", { domain: "deal.example", lifecyclestage: "opportunity" });
    hubspot.current.add("companies", { domain: "lead.example", lifecyclestage: "lead" });
    const first = await send("POST", DNC, as);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      added: 2,
      alreadyListed: 0,
      invalid: 0,
      truncated: false,
    });
    expect(await (await send("POST", DNC, as)).json()).toEqual({
      added: 0,
      alreadyListed: 2,
      invalid: 0,
      truncated: false,
    });
    const rows = await db().forWorkspace(workspaceId).select(dncDomains);
    expect(rows.map((row) => [row.domain, row.source]).sort()).toEqual([
      ["client.example", "crm"],
      ["deal.example", "crm"],
    ]);
    hubspot.current.failures.push("forbidden");
    const refused = await send("POST", DNC, as);
    expect(refused.status).toBe(422);
    expect(await refused.text()).not.toContain(FAKE_HUBSPOT_TOKEN);
  });

  it("AC-F048-4 removing the token stops the sync", async () => {
    const { workspaceId, as } = await setUp();
    await turnedOn(as);
    const removed = await send("DELETE", KEY, as);
    expect(await removed.json()).toMatchObject({
      items: [{ enabled: true, key: null, ready: false }],
    });
    await synced(triaged(workspaceId, await prospect(workspaceId)));
    expect(hubspot.current.requested).toEqual([]);
  });

  it("CR-139 a CRM holding more than IMPORT_ROWS_MAX domains imports the first, and says so", async () => {
    const { as } = await setUp();
    await turnedOn(as);
    for (let index = 0; index <= IMPORT_ROWS_MAX; index += 1)
      hubspot.current.add("companies", {
        domain: `c${String(index)}.example`,
        lifecyclestage: "customer",
      });
    const result = await send("POST", DNC, as);
    expect(await result.json()).toEqual({
      added: IMPORT_ROWS_MAX,
      alreadyListed: 0,
      invalid: 0,
      truncated: true,
    });
  });
});
