// CR-139: a run that keeps RESEARCH_EVIDENCE_MAX quotes saves all of them:
// more rows than one D1 statement binds go in as many inserts as needed.
import { RESEARCH_EVIDENCE_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import type { Extraction } from "./extract/pages.ts";
import {
  clock,
  companyIn,
  db,
  personaIn,
  provisionedWorkspace,
  researchOf,
  useResearch,
} from "./fixtures/research.ts";
import { saveQueries, startQuery } from "./store.ts";

useResearch();

const SENTENCES = Array.from(
  { length: RESEARCH_EVIDENCE_MAX },
  (_, at) => `Studio fact number ${String(at + 1)} about our retainer clients.`,
);

const EXTRACTION: Extraction = {
  brief: "A studio.",
  facts: {
    whatTheyDo: null,
    whoTheyServe: null,
    teamSize: null,
    locations: [],
    hiring: [],
    tools: [],
    signals: [],
  },
  evidence: SENTENCES.map((snippet, at) => ({
    rank: at + 1,
    sourceUrl: "https://northwindstudio.example/",
    pageTitle: "Home",
    snippet,
    supports: "who_they_serve",
    capturedAt: 1,
    pageHash: "0".repeat(64),
  })),
  pages: [],
  model: "Claude",
  provider: "agent",
  promptVersion: "research_company.v1",
  readHash: "0".repeat(64),
  thinReason: null,
};

describe("research evidence", () => {
  it("CR-139 saves every kept quote, past one statement's bound values", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const companyId = await companyIn(workspaceId, "northwindstudio.example");
    const persona = await personaIn(workspaceId, []);
    const params = {
      workspaceId,
      companyId,
      personaId: persona.id,
      personaVersion: persona.version,
      runId: newId("cor"),
      actor: persona.actor,
      correlationId: newId("cor"),
    };
    const data = db();
    const workspace = data.forWorkspace(workspaceId);
    await data.batch([startQuery(workspace, null, 0, params, clock.now())]);
    const { brief } = await researchOf(workspaceId, companyId);
    if (brief === null) throw new Error("the run has no brief");
    const saved = { thinReason: null, pages: [], extraction: EXTRACTION };
    await data.batch(saveQueries(workspace, brief, params, saved, clock.now()));
    const { evidence } = await researchOf(workspaceId, companyId);
    expect(evidence.map((item) => item.snippet)).toEqual(SENTENCES);
  });
});
