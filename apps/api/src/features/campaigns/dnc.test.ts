// T-053: do-not-contact domains (AC-F042-3): imported from a CSV (or a CRM's
// list), listed and removed; imports of companies skip them and no one at
// them is enrolled.
import { describe, expect, it } from "vitest";
import { domainOf, domainValues } from "./dnc.ts";
import { isSuppressed } from "../suppression/index.ts";
import {
  db,
  eventsOf,
  launchedCampaign,
  send,
  useRecordedWorkflows,
  useReview,
} from "./fixtures/campaigns.ts";

useReview();
useRecordedWorkflows();

describe("do-not-contact domains", () => {
  it("AC-F042-3 reads domains, web and email addresses from a CSV's domain column or one a line", () => {
    expect(
      domainValues("Company,Website\nAcme,https://www.acme.example/about\nBeta,beta.example"),
    ).toEqual(["https://www.acme.example/about", "beta.example"]);
    expect(domainValues("acme.example\nbeta.example")).toEqual(["acme.example", "beta.example"]);
    expect(domainOf("https://www.Acme.example/about")).toBe("acme.example");
    expect(domainOf("lena@lumenworks.example")).toBe("lumenworks.example");
    expect(domainOf("not a domain")).toBeNull();
  });

  it("CR-220 prefers a domain column to a website or email one, and never reads a profile link", () => {
    const row = "https://linkedin.com/in/ana,ana@gmail.com,https://acme.example,acme.example";
    expect(domainValues(`LinkedIn URL,Email,Website,Company domain\n${row}`)).toEqual([
      "acme.example",
    ]);
    expect(
      domainValues("LinkedIn URL,Email\nhttps://linkedin.com/in/ana,ana@acme.example"),
    ).toEqual(["ana@acme.example"]);
  });

  it("CR-220 leaves out addresses at personal mail providers, and counts them", async () => {
    const setUp = await launchedCampaign();
    const imported = await send("POST", "/v1/campaigns/do-not-contact/import", setUp.as, {
      csv: "email\nana@gmail.com\nben@acme.example",
    });
    expect(await imported.json()).toEqual({
      added: 1,
      alreadyListed: 0,
      invalid: 0,
      personal: 1,
    });
  });

  it("AC-F042-3 imports from a CSV, lists, skips company imports and refuses enrolment there", async () => {
    const setUp = await launchedCampaign();
    const csv =
      "Name,Domain\nNorthwind,northwind.example\nAcme,https://www.acme.example\nBad,not a domain\nAgain,ACME.example\n";
    const imported = await send("POST", "/v1/campaigns/do-not-contact/import", setUp.as, { csv });
    expect(imported.status).toBe(200);
    expect(await imported.json()).toEqual({ added: 2, alreadyListed: 0, invalid: 1, personal: 0 });
    const fromCrm = await send("POST", "/v1/campaigns/do-not-contact/import", setUp.as, {
      csv: "domain\nacme.example\nkiln.example",
      source: "crm",
    });
    expect(await fromCrm.json()).toEqual({ added: 1, alreadyListed: 1, invalid: 0, personal: 0 });
    const listed = await send("GET", "/v1/campaigns/do-not-contact", setUp.as);
    expect(await listed.json()).toMatchObject({
      items: [
        { domain: "acme.example", source: "csv" },
        { domain: "kiln.example", source: "crm" },
        { domain: "northwind.example", source: "csv" },
      ],
      next: null,
    });

    const preview = await send("POST", "/v1/imports/preview", setUp.as, {
      source: "domains",
      domains: "acme.example\nfresh.example",
    });
    expect(await preview.json()).toMatchObject({
      skipped: [{ row: 1, part: "company", reason: "do_not_contact" }],
    });

    const refused = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: { code: "campaign.do_not_contact" } });

    const removed = await send(
      "DELETE",
      "/v1/campaigns/do-not-contact/northwind.example",
      setUp.as,
    );
    expect(await removed.json()).toEqual({ removed: true });
    const approved = await send("POST", `/v1/review/${setUp.contactId}/approve`, setUp.as, {
      runId: setUp.runId,
    });
    expect(approved.status).toBe(200);
  });

  it("CR-164 one person is never emailed again, in any workspace, without blocking their domain", async () => {
    const setUp = await launchedCampaign();
    const path = "/v1/campaigns/do-not-contact/addresses";
    const denied = await send(
      "POST",
      path,
      { ...setUp.as, deny: "campaigns.launch" },
      { email: "ana@freemail.example" },
    );
    expect(denied.status).toBe(403);
    expect((await send("POST", path, setUp.as, { email: "freemail.example" })).status).toBe(400);
    // The same answer the second time: it never says who listed the address first.
    for (const email of [" Ana@Freemail.example".trim(), "ana@freemail.example"]) {
      const added = await send("POST", path, setUp.as, { email });
      expect(added.status).toBe(200);
      expect(await added.json()).toEqual({ suppressed: true });
    }
    expect(await isSuppressed(db(), "ana@freemail.example")).toBe(true);
    expect(await isSuppressed(db(), "ben@freemail.example")).toBe(false);
    const events = await eventsOf(setUp.workspaceId, "contact.suppressed");
    expect(events).toMatchObject([
      { actor: setUp.as.userId, payload: { reason: "manual", contactId: null } },
    ]);
    expect(JSON.stringify(events)).not.toContain("freemail");
    const listed = await send("GET", "/v1/campaigns/do-not-contact", setUp.as);
    expect(await listed.json()).toMatchObject({ items: [] });
  });
});
