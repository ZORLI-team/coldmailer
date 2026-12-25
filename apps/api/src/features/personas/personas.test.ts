// T-044: the personas API (F-034) in the Workers pool against local D1: a
// persona holds every part with its why note (AC-F034-1), saved versions
// never change (AC-F034-2), and each route sits behind its key
// (docs/permissions.md).
import { FIT_THRESHOLD_DEFAULT, RESEARCH_MAX_PAGES } from "@ce/core/constants";
import { personaVersions, personas } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  CONTENT,
  created,
  db,
  member,
  offerOf,
  provisionedWorkspace,
  send,
  usePersonas,
} from "./fixtures/personas.ts";

usePersonas();

describe("personas", () => {
  it("CL-SEC-01 reading needs resources.read; creating and saving versions need offers.update", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const owner = member(workspaceId);
    const persona = await created(owner, { ...CONTENT, scope: "shared" });
    const reviewer = { ...owner, deny: "offers.update" as const };
    expect((await send("GET", "/v1/personas", reviewer)).status).toBe(200);
    expect((await send("GET", `/v1/personas/${persona.id}`, reviewer)).status).toBe(200);
    expect((await send("POST", "/v1/personas", reviewer, CONTENT)).status).toBe(403);
    const edit = { ...CONTENT, version: 1 };
    expect((await send("PUT", `/v1/personas/${persona.id}`, reviewer, edit)).status).toBe(403);
    const outsider = { ...owner, deny: "resources.read" as const };
    expect((await send("GET", "/v1/personas", outsider)).status).toBe(403);
    expect((await send("GET", `/v1/personas/${persona.id}`, outsider)).status).toBe(403);
  });

  it("AC-F034-1 a persona holds titles, seniority, company filters, signals, keywords, negatives, pains, disqualifiers and research settings, each with a why note", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const offerId = await offerOf(as);
    const persona = await created(as, { ...CONTENT, offerId });
    const read = await send("GET", `/v1/personas/${persona.id}`, as);
    expect(read.status).toBe(200);
    const { name, offerId: noOffer, ...parts } = CONTENT;
    expect(noOffer).toBeNull();
    expect(await read.json()).toMatchObject({
      id: persona.id,
      name,
      version: 1,
      contentVersion: 1,
      offer: { id: offerId, name: "InvoiceBot" },
      ...parts,
      scope: "personal",
      mine: true,
      savedBy: as.userId,
    });
    for (const part of Object.values(parts)) expect(Object.keys(part)).toContain("why");

    const [row] = await db().forWorkspace(workspaceId).select(personaVersions, { limit: 1 });
    expect(row).toMatchObject({ personaId: persona.id, version: 1, offerId, ...parts });
  });

  it("AC-F034-1 a blank why note is kept as none; research takes the default page budget and fit threshold", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const persona = await created(as, {
      ...CONTENT,
      pains: { values: [], why: "  " },
      research: { pages: [], why: null },
    });
    const read = await (await send("GET", `/v1/personas/${persona.id}`, as)).json();
    expect(read).toMatchObject({
      pains: { values: [], why: null },
      research: {
        pages: [],
        maxPages: RESEARCH_MAX_PAGES,
        fitThreshold: FIT_THRESHOLD_DEFAULT,
        why: null,
      },
    });
  });

  it("AC-F034-2 an edit saves a new version; a saved version never changes; a stale edit answers 409", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const persona = await created(as);
    const edit = (version: number, titles: string[]) =>
      send("PUT", `/v1/personas/${persona.id}`, as, {
        ...CONTENT,
        name: "Agency finance lead, wider",
        titles: { values: titles, why: CONTENT.titles.why },
        version,
      });
    const second = await edit(1, ["Head of Finance", "Controller"]);
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ version: 2, contentVersion: 2 });
    const stale = await edit(1, ["Someone else's change"]);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: { code: "persona.version_changed" } });

    const first = await send("GET", `/v1/personas/${persona.id}?version=1`, as);
    expect(await first.json()).toMatchObject({
      version: 2,
      contentVersion: 1,
      name: CONTENT.name,
      titles: CONTENT.titles,
    });
    const current = await send("GET", `/v1/personas/${persona.id}`, as);
    expect(await current.json()).toMatchObject({
      contentVersion: 2,
      titles: { values: ["Head of Finance", "Controller"] },
    });
    expect((await send("GET", `/v1/personas/${persona.id}?version=3`, as)).status).toBe(404);
    const workspace = db().forWorkspace(workspaceId);
    expect(await workspace.select(personas)).toMatchObject([
      { id: persona.id, name: "Agency finance lead, wider", version: 2 },
    ]);
    expect((await workspace.select(personaVersions)).map((row) => row.version)).toEqual([1, 2]);
  });

  it("names the offer it is for, which must be one of the workspace's", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const offerId = await offerOf(as);
    const persona = await created(as, { ...CONTENT, offerId });
    const listed = await (await send("GET", "/v1/personas", as)).json();
    expect(listed).toEqual({
      items: [
        expect.objectContaining({
          id: persona.id,
          version: 1,
          offer: { id: offerId, name: "InvoiceBot" },
          scope: "personal",
          mine: true,
        }),
      ],
      next: null,
      nextCursor: null,
    });
    const elsewhere = member((await provisionedWorkspace()).workspaceId);
    const foreign = await send("POST", "/v1/personas", elsewhere, { ...CONTENT, offerId });
    expect(foreign.status).toBe(422);
    expect(await foreign.json()).toMatchObject({ error: { code: "persona.offer_not_found" } });
    const moved = await send("PUT", `/v1/personas/${persona.id}`, as, {
      ...CONTENT,
      offerId: "ofr_01JD0000000000000000000009",
      version: 1,
    });
    expect(moved.status).toBe(422);
  });

  it("refuses a persona it could not use: no name, a range upside down, settings out of bounds, unknown levels", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    for (const content of [
      { ...CONTENT, name: " " },
      { ...CONTENT, companies: { ...CONTENT.companies, employeesMin: 300 } },
      { ...CONTENT, research: { ...CONTENT.research, maxPages: CONTENT.research.maxPages + 1 } },
      { ...CONTENT, research: { ...CONTENT.research, maxPages: 0 } },
      { ...CONTENT, research: { ...CONTENT.research, fitThreshold: -1 } },
      { ...CONTENT, seniority: { values: ["emperor"], why: null } },
      { ...CONTENT, seniority: { values: ["head", "head"], why: null } },
      { ...CONTENT, titles: { values: [""], why: null } },
      { ...CONTENT, titles: { values: ["Head of Finance"] } },
      { ...CONTENT, scope: "instance" },
      { ...CONTENT, extra: true },
    ])
      expect((await send("POST", "/v1/personas", as, content)).status).toBe(400);
  });
});
