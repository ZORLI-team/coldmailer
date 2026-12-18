// CR-139: a run that keeps RESEARCH_EVIDENCE_MAX quotes saves all of them:
// more rows than one D1 statement binds go in as many inserts as needed.
import { RESEARCH_EVIDENCE_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  companyIn,
  extraction,
  northwindDomain,
  personaIn,
  provisionedWorkspace,
  researchOf,
  server,
  starter,
  useResearch,
  web,
} from "./fixtures/research.ts";
import { startResearch } from "./start.ts";

useResearch();

const SENTENCES = Array.from(
  { length: RESEARCH_EVIDENCE_MAX },
  (_, at) => `Studio fact number ${String(at + 1)} about our retainer clients.`,
);

describe("research evidence", () => {
  it("CR-139 saves every kept quote, past one statement's bound values", async () => {
    const domain = northwindDomain();
    web.site(domain, {
      pages: {
        "/": `<html><head><title>Home</title></head><body><p>${SENTENCES.join(" ")}</p></body></html>`,
      },
    });
    server.reply({
      content: extraction({
        evidence: SENTENCES.map((quote) => ({ page: 1, quote, supports: "who_they_serve" })),
      }),
    });
    const { workspaceId } = await provisionedWorkspace();
    const companyId = await companyIn(workspaceId, domain);
    const persona = await personaIn(workspaceId, []);
    const params = await startResearch(starter(), {
      workspaceId,
      companyId,
      personaId: persona.id,
      actor: persona.actor,
      correlationId: newId("cor"),
    });
    const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
    await instance.waitForStatus("complete");
    const { evidence } = await researchOf(workspaceId, companyId);
    expect(evidence.map((item) => item.snippet)).toEqual(SENTENCES);
  });
});
