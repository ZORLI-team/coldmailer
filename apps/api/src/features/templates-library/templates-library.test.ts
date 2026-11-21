// T-046: the shared template library (F-035) end to end in the Workers pool:
// templates read from the fake BuildBase's Collections with the org API
// token and cached (AC-F035-1), and copied into a workspace as a new
// personal item of the person who starts from one (AC-F035-2), each route
// behind its key, decided by BuildBase (docs/permissions.md).
import { personaVersions, personas, sequenceSteps, sequences } from "@ce/db";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../events/runtime.ts";
import { env } from "cloudflare:workers";
import {
  answered,
  refusal,
  clearCollectionsCache,
  COPIED_PERSONA,
  PERSONA_TEMPLATE,
  SEQUENCE_TEMPLATE,
  stockLibrary,
  team,
  useTemplateLibrary,
} from "./fixtures/library.ts";

const api = useTemplateLibrary();
const db = () => createEventRuntime(env).db;

interface TemplateList {
  items: { id: string; kind: string; name: string; industry: string | null }[];
  industries: string[];
  skipped: number;
}
interface PersonaAnswer {
  id: string;
  name: string;
  version: number;
  scope: string;
  mine: boolean;
  savedBy: string;
  offer: { id: string } | null;
}
interface SequenceAnswer {
  id: string;
  name: string;
  version: number;
  steps: { position: number; delayDays: number; subject: string | null; body: string }[];
}

const dataRequests = () => api.fake.requestsTo("/api/collections/data/");

describe("template library", () => {
  it("CL-SEC-01 listing needs resources.read; starting a persona needs offers.update, a sequence campaigns.launch", async () => {
    const t = await team(api);
    const ids = stockLibrary(api);
    expect((await t.as(t.reviewer, "/v1/template-library/personas")).status).toBe(200);
    expect((await t.as(t.reviewer, "/v1/template-library/sequences")).status).toBe(200);
    const persona = `/v1/template-library/personas/${ids.personas[0]}/start`;
    const sequence = `/v1/template-library/sequences/${ids.sequences[0]}/start`;
    expect((await t.post(t.reviewer, persona, {})).status).toBe(403);
    expect((await t.post(t.reviewer, sequence, {})).status).toBe(403);
    expect((await t.as(t.member, "/v1/template-library/personas")).status).toBe(200);
    expect((await api.call("/v1/template-library/personas", null)).status).toBe(401);
    expect(await db().forWorkspace(t.workspaceId).select(personas)).toEqual([]);
  });

  it("AC-F035-1 lists the persona and sequence templates read from BuildBase Collections with the org API token", async () => {
    const t = await team(api);
    const ids = stockLibrary(api);
    const listed = await answered<TemplateList>(
      await t.as(t.reviewer, "/v1/template-library/personas"),
      200,
    );
    expect(listed).toEqual({
      items: [
        {
          id: ids.personas[0],
          kind: "persona",
          name: PERSONA_TEMPLATE.name,
          description: PERSONA_TEMPLATE.description,
          industry: PERSONA_TEMPLATE.industry,
          persona: COPIED_PERSONA,
        },
      ],
      industries: ["Marketing agencies"],
      skipped: 0,
    });
    const steps = await answered<TemplateList & { items: { steps: unknown[] }[] }>(
      await t.as(t.reviewer, "/v1/template-library/sequences"),
      200,
    );
    expect(steps.items).toHaveLength(1);
    expect(steps.items[0]).toMatchObject({ id: ids.sequences[0], kind: "sequence" });
    expect(steps.items[0]?.steps).toEqual([
      expect.objectContaining({ delayDays: 0, subject: "Late invoices at {{company}}" }),
      expect.objectContaining({ delayDays: 3, subject: null }),
      expect.objectContaining({ delayDays: 7, subject: null }),
    ]);
    const requests = dataRequests();
    expect(requests.map((request) => request.path)).toEqual([
      "/api/collections/data/persona-templates",
      "/api/collections/data/sequence-templates",
    ]);
    for (const request of requests) {
      expect(request.orgToken).toBe(true);
      expect(request.sessionId).toBeUndefined();
    }
  });

  it("AC-F035-1 caches the templates: later reads, from any workspace, do not ask BuildBase again", async () => {
    const first = await team(api);
    const second = await team(api);
    stockLibrary(api);
    for (const t of [first, second, first])
      await answered(await t.as(t.member, "/v1/template-library/personas"), 200);
    expect(dataRequests()).toHaveLength(1);

    // A template added in BuildBase shows once the cached copy is dropped.
    stockLibrary(api, {
      personas: [PERSONA_TEMPLATE, { ...PERSONA_TEMPLATE, name: "Studio owner" }],
    });
    await clearCollectionsCache();
    const listed = await answered<TemplateList>(
      await second.as(second.member, "/v1/template-library/personas"),
      200,
    );
    expect(listed.items.map((item) => item.name)).toEqual([PERSONA_TEMPLATE.name, "Studio owner"]);
    expect(dataRequests()).toHaveLength(2);
  });

  it("AC-F035-1 an industry's playbook: only its templates, matched without case", async () => {
    const t = await team(api);
    stockLibrary(api, {
      personas: [
        PERSONA_TEMPLATE,
        { ...PERSONA_TEMPLATE, name: "Clinic manager", industry: "Dental clinics" },
        { ...PERSONA_TEMPLATE, name: "Any business", industry: null },
      ],
    });
    const listed = await answered<TemplateList>(
      await t.as(t.member, "/v1/template-library/personas?industry=dental%20CLINICS"),
      200,
    );
    expect(listed.items.map((item) => item.name)).toEqual(["Clinic manager"]);
    expect(listed.industries).toEqual(["Dental clinics", "Marketing agencies"]);
  });

  it("AC-F035-1 a template that fails its check is left out and counted; starting from it answers 422", async () => {
    const t = await team(api);
    const ids = stockLibrary(api, {
      personas: [
        PERSONA_TEMPLATE,
        { name: "Broken", content: { seniority: { values: ["boss"] } } },
      ],
    });
    const listed = await answered<TemplateList>(
      await t.as(t.member, "/v1/template-library/personas"),
      200,
    );
    expect(listed.items.map((item) => item.name)).toEqual([PERSONA_TEMPLATE.name]);
    expect(listed.skipped).toBe(1);
    expect(api.logs.some(({ line }) => line.msg === "templates left out of the library")).toBe(
      true,
    );
    const refused = await refusal(
      await t.post(t.member, `/v1/template-library/personas/${ids.personas[1]}/start`, {}),
      422,
    );
    expect(refused.code).toBe("template_library.template_invalid");
    expect(refused.details.fields).toEqual(["content.seniority.values.0"]);
    const missing = await t.post(t.member, "/v1/template-library/personas/nosuchrecord/start", {});
    expect((await refusal(missing, 404)).code).toBe("template_library.not_found");
  });

  it("AC-F035-1 a library BuildBase has no collection for is empty", async () => {
    const t = await team(api);
    const listed = await answered<TemplateList>(
      await t.as(t.member, "/v1/template-library/sequences"),
      200,
    );
    expect(listed).toEqual({ items: [], industries: [], skipped: 0 });
  });

  it("AC-F035-2 starting from a persona template copies it into the workspace as a new personal persona", async () => {
    const t = await team(api);
    const ids = stockLibrary(api);
    const copy = await answered<PersonaAnswer & typeof COPIED_PERSONA>(
      await t.post(t.member, `/v1/template-library/personas/${ids.personas[0]}/start`, {}),
      201,
    );
    expect(copy).toMatchObject({
      name: PERSONA_TEMPLATE.name,
      version: 1,
      scope: "personal",
      mine: true,
      savedBy: t.member._id,
      offer: null,
      ...COPIED_PERSONA,
    });
    const [row] = await db().forWorkspace(t.workspaceId).select(personaVersions);
    expect(row).toMatchObject({ personaId: copy.id, version: 1, ...COPIED_PERSONA });

    // Personal: the starter sees it; a colleague does not, until it is shared.
    expect((await t.as(t.member, `/v1/personas/${copy.id}`)).status).toBe(200);
    expect((await t.as(t.colleague, `/v1/personas/${copy.id}`)).status).toBe(404);
    const theirs = await answered<{ items: { id: string }[] }>(
      await t.as(t.colleague, "/v1/personas"),
      200,
    );
    expect(theirs.items).toEqual([]);

    // Starting again makes another copy; the template itself is unchanged.
    const again = await answered<PersonaAnswer>(
      await t.post(t.colleague, `/v1/template-library/personas/${ids.personas[0]}/start`, {
        name: "Agency finance lead, UK",
      }),
      201,
    );
    expect(again.id).not.toBe(copy.id);
    expect(again).toMatchObject({ name: "Agency finance lead, UK", mine: true, scope: "personal" });
    expect(api.fake.state.collections.get("persona-templates")?.[0]?.data).toEqual(
      PERSONA_TEMPLATE,
    );
  });

  it("AC-F035-2 a persona copy may name an offer of the workspace, and no other", async () => {
    const t = await team(api);
    const other = await team(api);
    const ids = stockLibrary(api);
    const offer = await answered<{ id: string }>(
      await t.post(t.member, "/v1/offers", {
        name: "InvoiceBot",
        oneLiner: "InvoiceBot sends payment reminders and stops them when an invoice is paid.",
        productUrl: null,
        valueProps: [],
        proofPoints: [],
        pricing: { text: null, published: false },
      }),
      201,
    );
    const path = `/v1/template-library/personas/${ids.personas[0]}/start`;
    const copy = await answered<PersonaAnswer>(
      await t.post(t.member, path, { offerId: offer.id }),
      201,
    );
    expect(copy.offer).toMatchObject({ id: offer.id });
    const refused = await other.post(other.member, path, { offerId: offer.id });
    expect((await refusal(refused, 422)).code).toBe("persona.offer_not_found");
    expect(await db().forWorkspace(other.workspaceId).select(personas)).toEqual([]);
  });

  it("AC-F035-2 starting from a sequence template copies it into the workspace as a new sequence of the starter", async () => {
    const t = await team(api);
    const ids = stockLibrary(api);
    const copy = await answered<SequenceAnswer>(
      await t.post(t.member, `/v1/template-library/sequences/${ids.sequences[0]}/start`, {}),
      201,
    );
    expect(copy).toMatchObject({ name: SEQUENCE_TEMPLATE.name, version: 1 });
    expect(copy.steps).toEqual([
      {
        position: 1,
        delayDays: 0,
        subject: "Late invoices at {{company}}",
        body: "Hi {{first_name}},\n\n{{ai:opener}}\n\nWorth a look?",
      },
      {
        position: 2,
        delayDays: 3,
        subject: null,
        body: "Hi {{first_name}}, a short nudge on my note above.",
      },
      { position: 3, delayDays: 7, subject: null, body: "Last one from me, {{first_name}}." },
    ]);
    const workspace = db().forWorkspace(t.workspaceId);
    expect(await workspace.select(sequences)).toEqual([
      expect.objectContaining({ id: copy.id, version: 1, createdBy: t.member._id }),
    ]);
    expect(await workspace.select(sequenceSteps)).toHaveLength(3);
  });

  it("AC-F035-2 nothing is copied when the template is missing or the request is refused", async () => {
    const t = await team(api);
    const ids = stockLibrary(api);
    const unknown = await t.post(t.member, "/v1/template-library/sequences/nosuchrecord/start", {});
    expect((await refusal(unknown, 404)).code).toBe("template_library.not_found");
    const extra = await t.post(
      t.member,
      `/v1/template-library/sequences/${ids.sequences[0]}/start`,
      {
        steps: [],
      },
    );
    expect(extra.status).toBe(400);
    const badId = await t.post(t.member, "/v1/template-library/personas/not%20an%20id/start", {});
    expect(badId.status).toBe(400);
    const workspace = db().forWorkspace(t.workspaceId);
    expect(await workspace.select(sequences)).toEqual([]);
    expect(await workspace.select(personas)).toEqual([]);
  });
});
