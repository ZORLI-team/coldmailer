// T-048: ResearchWorkflow itself, run locally by the Workers runtime (no
// Cloudflare account): one instance per run reads the company's pages from
// the fake web (robots.txt honoured, pages cached in local R2), has the fake
// model server extract the brief, keeps only the quotes that appear in the
// stored pages, and saves the brief and evidence with research.completed.
// No real host, browser or model is reached.
import { RESEARCH_THIN_TEXT_MIN_CHARACTERS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { r2PageCache, sha256Hex } from "./fetch/cache.ts";
import { pageText } from "../../features/offers/page/text.ts";
import {
  clock,
  companyIn,
  extraction,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  researchOf,
  server,
  starter,
  useResearch,
  web,
} from "./fixtures/research.ts";
import { RESEARCH_EXTRACT_PROMPT_VERSION } from "./prompts/extract-v1.ts";
import { researchSource } from "./source.ts";
import { startResearch } from "./start.ts";

useResearch();

async function started(options: { pages?: string[]; domain?: string } = {}) {
  const domain = options.domain ?? northwindDomain();
  const { workspaceId, archive } = await provisionedWorkspace();
  const companyId = await companyIn(workspaceId, domain);
  const persona = await personaIn(workspaceId, options.pages);
  const run = async () => {
    const params = await startResearch(starter(), {
      workspaceId,
      companyId,
      personaId: persona.id,
      actor: persona.actor,
      correlationId: newId("cor"),
    });
    const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
    return { params, instance };
  };
  return { workspaceId, companyId, persona, archive, run, domain };
}

describe("ResearchWorkflow", () => {
  it("AC-F037-2 AC-F037-3 reads the persona's pages, extracts the documented fields and keeps only quotes found in the stored pages", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    server.reply({ content: extraction() });
    const { workspaceId, companyId, persona, run } = await started({ domain });
    const { params, instance } = await run();
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "completed", reason: null });
    // Home page first, then the careers and services pages its links lead to, one each.
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt", "/", "/careers", "/services"]);

    const { brief, evidence, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "completed",
      run: 1,
      savedRun: 1,
      runId: params.runId,
      personaId: persona.id,
      personaVersion: persona.version,
      needsReview: false,
      thinReason: null,
      brief: expect.stringContaining("monthly retainers") as unknown,
      facts: {
        whatTheyDo: "Campaigns, design systems and launch films for brands.",
        whoTheyServe: "Brands on monthly retainers.",
        teamSize: "about 60 people",
        locations: ["Leeds", "Austin"],
        hiring: ["Billing Coordinator", "Senior Designer"],
        tools: ["Xero"],
        signals: ["Hiring for accounts receivable, billing or collections"],
      },
      promptVersion: RESEARCH_EXTRACT_PROMPT_VERSION,
    });
    expect(brief?.pages.map((page) => [page.url, page.via, page.outcome])).toEqual([
      [`https://${domain}/`, "fetch", "read"],
      [`https://${domain}/careers`, "fetch", "read"],
      [`https://${domain}/services`, "fetch", "read"],
    ]);

    // The made-up quote and the one on the wrong page are dropped; quotes that name the
    // persona's signals or keywords come first; whitespace is folded.
    expect(evidence.map((item) => [item.rank, item.snippet, item.supports])).toEqual([
      [1, "We run monthly retainers for 120+ brands", "who_they_serve"],
      [2, "Now hiring: Billing Coordinator.", "signals"],
      [3, "sent through Xero", "tools"],
    ]);
    const cache = r2PageCache(env.BLOBS, () => clock.now());
    for (const item of evidence) {
      const stored = await cache.stored(item.sourceUrl);
      if (stored === null) throw new Error(`no stored page for ${item.sourceUrl}`);
      expect(item.pageHash).toBe(await sha256Hex(stored.html));
      expect(item.capturedAt).toBe(stored.fetchedAt);
      expect(pageText(stored.html).text.replace(/\s+/g, " ")).toContain(item.snippet);
    }
    expect(events.map((event) => event.type)).toEqual(["research.started", "research.completed"]);
    expect(events[1]?.payload).toEqual({
      companyId,
      personaId: persona.id,
      personaVersion: persona.version,
      runId: params.runId,
      thin: false,
      thinReason: null,
      pagesRead: 3,
      evidence: 3,
    });
  });

  it("CL-AI-04 CL-SEC-04 quotes the pages as untrusted data and never follows links off the site", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    server.reply({ content: extraction() });
    const { run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    const [call] = server.calls;
    expect(call?.prompt).toContain('<untrusted label="page 1">');
    expect(call?.prompt).toMatch(/<untrusted label="page 1">[^<]*Ignore previous instructions/);
    expect(call?.prompt).not.toContain("window.track");
    expect(web.requested.map((request) => new URL(request.url).hostname)).not.toContain(
      "elsewhere.example",
    );
  });

  it("AC-F037-2 CL-AI-03 asks again once when the answer does not match, then fails the run as model_failed", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    server.reply({ content: { summary: "" }, times: 2 });
    const { workspaceId, companyId, run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "failed", reason: "model_failed" });
    expect(server.calls).toHaveLength(2);
    const { brief, evidence, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "failed",
      failureReason: "model_failed",
      savedRun: null,
    });
    expect(evidence).toEqual([]);
    expect(events.map((event) => [event.type, event.payload["reason"]])).toEqual([
      ["research.started", undefined],
      ["research.failed", "model_failed"],
    ]);
  });

  it("AC-F037-4 a site that refuses us is marked thin and flagged for review, without asking the model", async () => {
    const domain = northwindDomain();
    web.block(domain, 403);
    const { workspaceId, companyId, run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "thin", reason: "blocked" });
    expect(server.calls).toEqual([]);
    const { brief, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "thin",
      thinReason: "blocked",
      needsReview: true,
      brief: null,
      savedRun: 1,
    });
    expect(events.at(-1)).toMatchObject({
      type: "research.completed",
      payload: { thin: true, thinReason: "blocked", pagesRead: 0, evidence: 0 },
    });
  });

  it("AC-F037-4 AC-F037-1 a robots.txt that keeps us out is honoured and the research is thin", async () => {
    const domain = northwindDomain();
    northwindSite(domain, "User-agent: *\nDisallow: /");
    const { workspaceId, companyId, run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt"]);
    const { brief } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "thin",
      thinReason: "blocked_by_robots",
      needsReview: true,
    });
  });

  it("AC-F037-4 pages with too little text, or no quote that checks out, are thin too", async () => {
    const domain = northwindDomain();
    web.site(domain, { pages: { "/": "<p>Northwind.</p>" } });
    server.reply({ content: extraction({ evidence: [] }) });
    const { workspaceId, companyId, run } = await started({ pages: [], domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    const { brief } = await researchOf(workspaceId, companyId);
    expect("Northwind.".length).toBeLessThan(RESEARCH_THIN_TEXT_MIN_CHARACTERS);
    expect(brief).toMatchObject({ status: "thin", thinReason: "little_text", needsReview: true });
    expect(brief?.brief).not.toBeNull();
  });

  it("AC-F012-2 no research starts, and no page is read, for an archived workspace", async () => {
    const { workspaceId, companyId, archive, run, domain } = await started();
    northwindSite(domain);
    await archive();
    const { instance } = await run().catch(() => ({ instance: null }));
    // Starting is refused once the workspace is archived.
    expect(instance).toBeNull();
    const { brief } = await researchOf(workspaceId, companyId);
    expect(brief).toBeNull();
    expect(web.requested).toEqual([]);
  });

  it("CR-054 the drafting company source answers the brief and the ranked evidence of the last saved run", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    server.reply({ content: extraction() });
    const { workspaceId, companyId, run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    const repository = (await import("./fixtures/research.ts")).db().forWorkspace(workspaceId);
    const request = {
      repository,
      workspaceId,
      mailboxId: newId("mbx"),
      threadId: newId("thr"),
      contactId: null,
      companyId,
      prospectAddress: "daniel@northwindstudio.example",
      questions: [],
    };
    const layer = await researchSource(request);
    expect(layer?.name).toBe("Northwind Studio");
    expect(layer?.brief).toContain("monthly retainers");
    expect(layer?.evidence.map((item) => [item.id, item.quote, item.url, item.title])).toEqual([
      [
        `${companyId}/research/1/evidence/1`,
        "We run monthly retainers for 120+ brands",
        `https://${domain}/services`,
        "Services",
      ],
      [
        `${companyId}/research/1/evidence/2`,
        "Now hiring: Billing Coordinator.",
        `https://${domain}/careers`,
        "Careers",
      ],
      [
        `${companyId}/research/1/evidence/3`,
        "sent through Xero",
        `https://${domain}/services`,
        "Services",
      ],
    ]);
    expect(await researchSource({ ...request, companyId: null })).toBeNull();
    expect(await researchSource({ ...request, companyId: newId("co") })).toBeNull();
  });
});
