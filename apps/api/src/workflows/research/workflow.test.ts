// T-048, CR-185: ResearchWorkflow itself, run locally by the Workers runtime
// (no Cloudflare account): one instance per run reads the company's pages
// from the fake web (robots.txt honoured, pages cached in local R2) and
// hands the research over to an agent; a second one saves the brief and the
// evidence the agent's checked answers give, with research.completed. A site
// nobody can read ends as thin research. No real host or browser is reached.
import { RESEARCH_THIN_TEXT_MIN_CHARACTERS } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../platform/digest.ts";
import { r2PageCache } from "./fetch/cache.ts";
import { pageText } from "../../features/offers/page/text.ts";
import { researched, useResearchTasks } from "../../features/tasks/fixtures/research.ts";
import {
  clock,
  companyIn,
  db,
  northwindDomain,
  northwindSite,
  personaIn,
  provisionedWorkspace,
  researchOf,
  starter,
  web,
} from "./fixtures/research.ts";
import { researchSource } from "./source.ts";
import { startResearch } from "./start.ts";

useResearchTasks();

const NOTHING_FOUND = { must_have_1: null, signal_1: null, team_size: null, hiring: null };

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
  it("AC-F037-2 reads the persona's pages, never follows links off the site, and hands them over", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    const { workspaceId, companyId, persona, run } = await started({ domain });
    const { params, instance } = await run();
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "waiting", reason: null });
    // Home page first, then the careers and services pages its links lead to, one each.
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt", "/", "/careers", "/services"]);
    expect(web.requested.map((request) => new URL(request.url).hostname)).not.toContain(
      "elsewhere.example",
    );
    const { brief, evidence, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "waiting",
      run: 1,
      savedRun: null,
      runId: params.runId,
      personaId: persona.id,
      personaVersion: persona.version,
      brief: null,
    });
    expect(evidence).toEqual([]);
    expect(events.map((event) => event.type)).toEqual(["research.started", "research.handed_over"]);
  });

  it("AC-F037-2 AC-F037-3 saves the documented fields and the quotes, each from its stored page", async () => {
    const domain = northwindDomain();
    northwindSite(domain);
    const { workspaceId, companyId, persona } = await started({ domain });
    const { params, status } = await researched({ workspaceId, companyId, domain, persona });
    expect(status).toBe("completed");
    const { brief, evidence, events } = await researchOf(workspaceId, companyId);
    expect(brief).toMatchObject({
      status: "completed",
      savedRun: 1,
      runId: params.runId,
      needsReview: false,
      thinReason: null,
      brief: expect.stringContaining("monthly retainers") as unknown,
      facts: {
        teamSize: "about 60 people",
        hiring: ["Billing Coordinator"],
        signals: ["Hiring for accounts receivable, billing or collections"],
      },
      provider: "agent",
    });
    expect(brief?.pages.map((page) => [page.url, page.via, page.outcome])).toEqual([
      [`https://${domain}/`, "fetch", "read"],
      [`https://${domain}/careers`, "fetch", "read"],
      [`https://${domain}/services`, "fetch", "read"],
    ]);
    expect(evidence.length).toBeGreaterThan(0);
    const cache = r2PageCache(env.BLOBS, () => clock.now());
    for (const item of evidence) {
      const stored = await cache.stored(item.sourceUrl);
      if (stored === null) throw new Error(`no stored page for ${item.sourceUrl}`);
      expect(item.pageHash).toBe(await sha256Hex(stored.html));
      expect(item.capturedAt).toBe(stored.fetchedAt);
      expect(pageText(stored.html).text.replace(/\s+/g, " ")).toContain(item.snippet);
    }
    expect(events.at(-1)).toEqual({
      type: "research.completed",
      payload: {
        companyId,
        personaId: persona.id,
        personaVersion: persona.version,
        runId: params.runId,
        thin: false,
        thinReason: null,
        pagesRead: 3,
        evidence: evidence.length,
      },
    });
  });

  it("AC-F037-4 a site that refuses us is marked thin and flagged for review", async () => {
    const domain = northwindDomain();
    web.block(domain, 403);
    const { workspaceId, companyId, run } = await started({ domain });
    const { instance } = await run();
    await instance.waitForStatus("complete");
    expect(await instance.getOutput()).toEqual({ status: "thin", reason: "blocked" });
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

  it("AC-F037-4 pages with too little text are thin once an agent says what there is", async () => {
    const domain = northwindDomain();
    web.site(domain, { pages: { "/": "<p>Northwind.</p>" } });
    const { workspaceId, companyId, persona } = await started({ pages: [], domain });
    await researched({ workspaceId, companyId, domain, persona }, NOTHING_FOUND);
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
    const { workspaceId, companyId, persona } = await started({ domain });
    await researched({ workspaceId, companyId, domain, persona });
    const repository = db().forWorkspace(workspaceId);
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
    const { evidence } = await researchOf(workspaceId, companyId);
    expect(layer?.evidence.map((item) => [item.id, item.quote, item.url, item.title])).toEqual(
      evidence.map((item) => [
        `${companyId}/research/1/evidence/${String(item.rank)}`,
        item.snippet,
        item.sourceUrl,
        item.pageTitle,
      ]),
    );
    expect(await researchSource({ ...request, companyId: null })).toBeNull();
    expect(await researchSource({ ...request, companyId: newId("co") })).toBeNull();
  });
});
