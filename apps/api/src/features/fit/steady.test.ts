// CR-178: one company and persona get one score. Extraction and scoring ask
// the model at temperature 0; a run that read the same pages for the same
// persona version keeps the score instead of asking again; the rules that
// rule a company out are asked of its pages, with a quote checked by code,
// and reach the scorer; an unknown staff number is said, not guessed.
import { PAGE_CACHE_DAYS } from "@ce/core/constants";
import { eq, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  extraction,
  fitAnswer,
  fitRecordOf,
  researched,
  researchSetUp,
  send,
  server,
  useResearch,
  web,
} from "./fixtures/fit.ts";
import { CONTENT } from "../personas/fixtures/personas.ts";

useResearch();

const FIT_PROMPT = /^The persona:/;
const DAY_MS = 24 * 60 * 60 * 1000;
const fitCalls = () => server.calls.filter((call) => FIT_PROMPT.test(call.prompt));

/** Queues one run's answers: the extraction, then the score. */
function answers(score: number, reason: string, found: Record<string, unknown> = {}) {
  server.reply({ content: extraction(found) });
  server.reply({ match: FIT_PROMPT, content: fitAnswer(score, reason) });
}

describe("a steady fit score", () => {
  it("CR-178 the extraction and the score are asked at temperature 0", async () => {
    const setUp = await researchSetUp();
    answers(82, "Agency on retainers.");
    await researched(setUp);
    expect(server.calls).toHaveLength(2);
    for (const call of server.calls) expect(call.body).toMatchObject({ temperature: 0 });
  });

  it("CR-178 a second run over the same pages and persona version keeps the score and does not ask again", async () => {
    const setUp = await researchSetUp();
    answers(61, "Agency on retainers.");
    await researched(setUp);
    // The model would now turn the company away, though nothing about it changed.
    answers(40, "Not sure about this one.", { summary: "A studio for brands." });
    const { params } = await researched(setUp);
    expect(fitCalls()).toHaveLength(1);
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "accepted",
      score: 61,
      reason: "Agency on retainers.",
      runId: params.runId,
    });
    expect(events.map((event) => event.payload["score"])).toEqual([61, 61]);
  });

  it("CR-178 a changed page or a new persona version is scored again", async () => {
    const setUp = await researchSetUp();
    answers(61, "Agency on retainers.");
    await researched(setUp);
    const as = { workspaceId: setUp.workspaceId, userId: setUp.persona.actor };
    const saved = await send("PUT", `/v1/personas/${setUp.persona.id}`, as, {
      ...CONTENT,
      version: setUp.persona.version,
      pains: { values: ["Too many small invoices"], why: null },
    });
    expect(saved.status).toBe(200);
    answers(70, "Many small invoices.");
    await researched(setUp);
    expect((await fitRecordOf(setUp.workspaceId, setUp.companyId)).row?.score).toBe(70);

    clock.advance((PAGE_CACHE_DAYS + 1) * DAY_MS);
    web.site(setUp.domain, {
      pages: {
        "/": `<html><body><p>${"We now build software for hospitals. ".repeat(20)}</p></body></html>`,
      },
    });
    answers(20, "Builds hospital software.", {
      evidence: [{ page: 1, quote: "We now build software for hospitals.", supports: "summary" }],
    });
    await researched(setUp);
    expect((await fitRecordOf(setUp.workspaceId, setUp.companyId)).row).toMatchObject({
      status: "rejected",
      score: 20,
    });
  });

  it("CR-178 the pages are asked about each rule that rules a company out, and the scorer reads the checked answer", async () => {
    const setUp = await researchSetUp();
    answers(30, "Pages show it is ruled out.", {
      ruled_out: [{ rule: 1, shown: true, page: 3, quote: "Retainers start at three months" }],
    });
    await researched(setUp);
    const [extractionCall] = server.calls;
    expect(extractionCall?.prompt).toContain(
      "Rules that rule a company out:\n1. Fewer than 10 staff",
    );
    expect(fitCalls()[0]?.prompt).toContain(
      'Rules a company out, "Fewer than 10 staff": the pages show it: "Retainers start at three months"',
    );
    const [brief] = await db()
      .forWorkspace(setUp.workspaceId)
      .select(researchBriefs, { where: eq(researchBriefs.companyId, setUp.companyId) });
    expect(brief?.facts?.disqualifiers).toEqual([
      { rule: "Fewer than 10 staff", quote: "Retainers start at three months" },
    ]);
  });

  it("CR-178 a rule shown only by words that are not on the page counts as not shown", async () => {
    const setUp = await researchSetUp();
    answers(80, "Agency on retainers.", {
      ruled_out: [{ rule: 1, shown: true, page: 1, quote: "We are a team of six." }],
    });
    await researched(setUp);
    expect(fitCalls()[0]?.prompt).toContain(
      'Rules a company out, "Fewer than 10 staff": the pages read do not show it',
    );
  });

  it("CR-178 an unknown staff number is told to the scorer and said in the reason", async () => {
    const unknown = await researchSetUp();
    answers(70, "Agency on retainers.", { team_size: null });
    await researched(unknown);
    expect(fitCalls()[0]?.prompt).toContain("Staff: not known");
    expect((await fitRecordOf(unknown.workspaceId, unknown.companyId)).row?.reason).toBe(
      "Agency on retainers. Staff number not known.",
    );
    // The pages of the next one say it, so nothing is added.
    const stated = await researchSetUp();
    answers(70, "Agency on retainers.");
    await researched(stated);
    expect(fitCalls()[1]?.prompt).not.toContain("Staff: not known");
    expect((await fitRecordOf(stated.workspaceId, stated.companyId)).row?.reason).toBe(
      "Agency on retainers.",
    );
  });
});
