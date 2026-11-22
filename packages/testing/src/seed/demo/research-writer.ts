/**
 * The demo's research (T-048): each agency of the running example
 * researched once for the demo persona, its brief the example's summary and
 * its evidence the quotes the example saved from its pages, best first, as
 * a finished run of the research Workflow leaves them. The pages are not
 * stored in R2 by the seed; each quote's page hash is the SHA-256 of the
 * small stand-in page that holds it (`demoPageHtml`). Rewritten on every
 * seed.
 */
import { createHash } from "node:crypto";
import { createIdFactory, type Id } from "@ce/core/ids";
import { evidence, inArray, researchBriefs, type ResearchPage } from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import type { DemoCompany, DemoEvidence } from "./types.ts";
import type { DemoWriteContext, DemoWriter } from "./writers.ts";

const RUN_ID_FILL = 64;
/** Rows per insert, so no statement binds more values than D1 allows (D1_BOUND_PARAMETERS_MAX). */
const BRIEFS_PER_INSERT = 4;
const EVIDENCE_PER_INSERT = 5;

function slices<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < rows.length; at += size) out.push(rows.slice(at, at + size));
  return out;
}
const HIRING = /^now hiring:\s*/i;

/** The demo run's id for the company at `index`: the same on every seed. */
export function demoResearchRunId(index: number): Id<"cor"> {
  const fill = RUN_ID_FILL + index;
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(fill) })("cor");
}

/** The stand-in page a demo quote was saved from. */
export function demoPageHtml(item: DemoEvidence): string {
  return `<html><head><title>${item.pageTitle}</title></head><body><p>${item.quote}</p></body></html>`;
}

const hashOf = (item: DemoEvidence) =>
  createHash("sha256").update(demoPageHtml(item)).digest("hex");

function pagesOf(company: DemoCompany): ResearchPage[] {
  const pages = new Map<string, ResearchPage>();
  for (const item of company.evidence)
    pages.set(item.url, {
      address: item.url,
      url: item.url,
      title: item.pageTitle,
      via: "fetch",
      outcome: "read",
      hash: hashOf(item),
      fetchedAt: Date.parse(item.savedAt),
    });
  return [...pages.values()];
}

export const researchWriter: DemoWriter = {
  name: "research",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target, data } = context;
    const workspace = db.forWorkspace(workspaceId);
    const ids = data.companies.map((company) => company.id);
    const briefs = data.companies.map((company, index) => {
      const savedAt = Math.max(...company.evidence.map((item) => Date.parse(item.savedAt)));
      return {
        companyId: company.id,
        run: 1,
        runId: demoResearchRunId(index),
        savedRun: 1,
        personaId: data.persona.id,
        personaVersion: data.persona.version,
        status: "completed" as const,
        thinReason: null,
        failureReason: null,
        needsReview: false,
        brief: company.summary,
        facts: {
          whatTheyDo: null,
          whoTheyServe: null,
          teamSize: company.teamSize,
          locations: [],
          hiring: company.evidence
            .filter((item) => HIRING.test(item.quote))
            .map((item) => item.quote.replace(HIRING, "")),
          tools: [],
          signals: [],
        },
        pages: pagesOf(company),
        model: null,
        provider: null,
        promptVersion: null,
        startedBy: target.ownerId,
        startedAt: savedAt,
        finishedAt: savedAt,
      };
    });
    const quotes = data.companies.flatMap((company) =>
      company.evidence.map((item, at) => ({
        companyId: company.id,
        run: 1,
        rank: at + 1,
        sourceUrl: item.url,
        pageTitle: item.pageTitle,
        snippet: item.quote,
        supports: HIRING.test(item.quote) ? "hiring" : "what_they_do",
        capturedAt: Date.parse(item.savedAt),
        pageHash: hashOf(item),
      })),
    );
    for (const query of [
      workspace.delete(evidence, inArray(evidence.companyId, ids)),
      workspace.delete(researchBriefs, inArray(researchBriefs.companyId, ids)),
      ...slices(briefs, BRIEFS_PER_INSERT).map((rows) => workspace.insert(researchBriefs, rows)),
      ...slices(quotes, EVIDENCE_PER_INSERT).map((rows) => workspace.insert(evidence, rows)),
    ])
      context.uow.add(query);
    return briefs.length + quotes.length;
  },
};
