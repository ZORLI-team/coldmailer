// T-047: what imported companies and people give the rest of the product,
// in the Workers pool against local D1: the companies list and one company
// with its people (workspace-scoped), the outreach filter's contacts lookup
// (CR-050), the drafting contact layer (CR-054), the time zone enrolments
// use (CR-059), and the batched suppression check matching `isSuppressed`
// (CR-048).
import { COMPANIES_PAGE_SIZE } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { createDraftingSources, draftingSources } from "../drafting/index.ts";
import { knownParty, outreachDirectory } from "../inbound/directory.ts";
import { isSuppressed } from "../suppression/index.ts";
import {
  db,
  imported,
  member,
  MESSY_CSV,
  provisionedWorkspace,
  send,
  suppressed,
  useMailboxesApi,
} from "./fixtures/imports.ts";
import { contactSource, contactTimeZone } from "./lookups.ts";
import { suppressedAmong } from "../suppression/index.ts";

useMailboxesApi();

interface Page {
  items: { id: string; domain: string; name: string | null; people: number }[];
  next: string | null;
}

describe("companies", () => {
  it("AC-F036-1 lists the workspace's imported companies, newest first, with the people known at each", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await imported(as, { source: "domains", domains: "kilnandco.example" });
    await imported(as, { source: "csv", csv: MESSY_CSV, fileName: null });
    const response = await send("GET", "/v1/companies", as);
    expect(response.status).toBe(200);
    const page = await response.json<Page>();
    expect(page.next).toBeNull();
    expect(page.items.map((item) => [item.domain, item.people])).toEqual([
      ["fieldnotedesign.example", 0],
      ["harborandpine.example", 0],
      ["northwindstudio.example", 1],
      ["copperleafdigital.example", 2],
      ["kilnandco.example", 0],
    ]);
    const copperleaf = page.items[3];
    const one = await send("GET", `/v1/companies/${copperleaf?.id ?? ""}`, as);
    expect(await one.json()).toMatchObject({
      domain: "copperleafdigital.example",
      name: "Copperleaf Digital",
      people: [
        {
          email: "priya@copperleafdigital.example",
          name: "Priya Raman",
          timeZone: "Europe/London",
        },
        { email: "james@copperleafdigital.example", name: "James Holt", timeZone: null },
      ],
    });
    const stranger = member((await provisionedWorkspace()).workspaceId);
    const hidden = await send("GET", `/v1/companies/${copperleaf?.id ?? ""}`, stranger);
    expect(hidden.status).toBe(404);
    expect((await (await send("GET", "/v1/companies", stranger)).json<Page>()).items).toEqual([]);
  });

  it("AC-F036-1 pages through companies by id", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const domains = Array.from(
      { length: COMPANIES_PAGE_SIZE + 2 },
      (_, at) => `p${String(at)}.example`,
    );
    await imported(as, { source: "domains", domains: domains.join("\n") });
    const first = await (await send("GET", "/v1/companies", as)).json<Page>();
    expect(first.items).toHaveLength(COMPANIES_PAGE_SIZE);
    expect(first.next).not.toBeNull();
    const second = await (
      await send("GET", `/v1/companies?before=${first.next ?? ""}`, as)
    ).json<Page>();
    expect(second.items).toHaveLength(2);
    expect(second.next).toBeNull();
    const seen = new Set([...first.items, ...second.items].map((item) => item.domain));
    expect(seen.size).toBe(domains.length);
  });

  it("CR-176 finds companies by part of their name or domain, in any case, in this workspace only", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    await imported(as, { source: "csv", csv: MESSY_CSV, fileName: "agencies.csv" });
    const found = async (q: string, who = as) =>
      (
        await (await send("GET", `/v1/companies?q=${encodeURIComponent(q)}`, who)).json<Page>()
      ).items.map((item) => item.domain);
    expect(await found("COPPERLEAF")).toEqual(["copperleafdigital.example"]);
    expect(await found("leafdigital.ex")).toEqual(["copperleafdigital.example"]);
    expect(await found("%")).toEqual([]);
    expect(await found("no such company")).toEqual([]);
    const stranger = member((await provisionedWorkspace()).workspaceId);
    expect(await found("copperleaf", stranger)).toEqual([]);
    expect((await send("GET", "/v1/companies?q=%20", as)).status).toBe(400);
  });

  it("AC-F036-1 lists the latest imports and reads one with its skipped rows", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const result = await imported(as, { source: "csv", csv: MESSY_CSV, fileName: "agencies.csv" });
    const list = await (await send("GET", "/v1/imports", as)).json<{ items: { id: string }[] }>();
    expect(list.items.map((item) => item.id)).toEqual([result.id]);
    const one = await send("GET", `/v1/imports/${result.id}`, as);
    expect(await one.json()).toMatchObject({
      id: result.id,
      fileName: "agencies.csv",
      importedBy: as.userId,
      skipped: result.skipped,
    });
    const missing = await send("GET", `/v1/imports/${newId("cor")}`, as);
    expect(missing.status).toBe(404);
  });

  it("CR-050 mail from an imported person is outreach: the outreach filter names them and their company", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await imported(member(workspaceId), { source: "csv", csv: MESSY_CSV, fileName: null });
    const workspace = db().forWorkspace(workspaceId);
    const known = await knownParty(workspace, "daniel@northwindstudio.example", outreachDirectory);
    const [northwind] = (
      await (await send("GET", "/v1/companies", member(workspaceId))).json<Page>()
    ).items.filter((item) => item.domain === "northwindstudio.example");
    expect(known).toMatchObject({ companyId: northwind?.id });
    expect(known?.contactId).toMatch(/^ct_/);
    expect(await knownParty(workspace, "stranger@elsewhere.example", outreachDirectory)).toBeNull();
    const other = db().forWorkspace((await provisionedWorkspace()).workspaceId);
    expect(await knownParty(other, "daniel@northwindstudio.example", outreachDirectory)).toBeNull();
  });

  it("CR-054 reply drafts read the imported person's name, title and time zone as the contact layer", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await imported(member(workspaceId), { source: "csv", csv: MESSY_CSV, fileName: null });
    const request = {
      repository: db().forWorkspace(workspaceId),
      workspaceId,
      mailboxId: newId("mbx"),
      threadId: newId("thr"),
      contactId: null,
      companyId: null,
      prospectAddress: "priya@copperleafdigital.example",
      questions: [],
    };
    const expected = {
      name: "Priya Raman",
      title: "Head of Finance; billing",
      timezone: "Europe/London",
      outcomes: [],
    };
    expect(await contactSource(request)).toEqual(expected);
    expect(await draftingSources.load("contact", request)).toEqual(expected);
    expect(await contactSource({ ...request, prospectAddress: "nobody@else.example" })).toBeNull();
    const byId = await knownParty(request.repository, request.prospectAddress, outreachDirectory);
    const viaId = await contactSource({
      ...request,
      prospectAddress: "nobody@else.example",
      contactId: byId?.contactId ?? null,
    });
    expect(viaId).toEqual(expected);
    expect(await createDraftingSources().load("contact", request)).toBeNull();
  });

  it("CR-059 each person keeps their IANA time zone for the send window of their enrolments", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await imported(member(workspaceId), { source: "csv", csv: MESSY_CSV, fileName: null });
    const workspace = db().forWorkspace(workspaceId);
    expect(await contactTimeZone(workspace, "Daniel@NorthwindStudio.example")).toBe(
      "America/New_York",
    );
    expect(await contactTimeZone(workspace, "james@copperleafdigital.example")).toBeNull();
    expect(await contactTimeZone(workspace, "nobody@else.example")).toBeNull();
  });

  it("AC-F036-2 the import's suppression check finds what isSuppressed finds", async () => {
    const { workspaceId } = await provisionedWorkspace();
    await suppressed(workspaceId, "owen@kilnandco.example");
    const addresses = ["owen@kilnandco.example", "tom@harborandpine.example"];
    const found = await suppressedAmong(db(), addresses);
    for (const address of addresses)
      expect(found.has(address)).toBe(await isSuppressed(db(), address));
    expect([...found]).toEqual(["owen@kilnandco.example"]);
  });
});
