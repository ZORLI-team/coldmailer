// T-051: angle writing as a step of the ResearchWorkflow, run locally by
// the Workers runtime: for a company fit scoring accepted, the fake model
// server writes each contact's angle, code checks every cited snippet
// against the evidence the run stores, regenerates once, then flags; the
// row and angle.drafted commit together. No real host or model is reached.
import { evidence as evidenceTable, asc, eq } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { researchContextOn } from "../../workflows/research/deps.ts";
import { setSection } from "../models/fixtures/models.ts";
import { sendingSection } from "../send/index.ts";
import {
  ANGLE_PROMPT,
  angleExtraction,
  anglesOf,
  angleSetUp,
  cleanAngle,
  db,
  FIT_PROMPT,
  fitAnswer,
  researched,
  server,
  useContacts,
  useResearch,
  web,
} from "./fixtures/angles.ts";
import { ANGLE_PROMPT_VERSION } from "./prompts/angle-v6.ts";
import { writeAnglesInRun } from "./research-step.ts";

useResearch();
useContacts();

const angleCalls = () => server.calls.filter((call) => ANGLE_PROMPT.test(call.prompt));

/** The model's extraction and an accepted fit score, then the given angle answers. */
function script(...answers: Record<string, unknown>[]): void {
  server.reply({ content: angleExtraction() });
  server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
  for (const content of answers) server.reply({ match: ANGLE_PROMPT, content });
}

const fabricated = () => {
  const answer = cleanAngle();
  return {
    ...answer,
    claims: answer.claims.map((claim, at) =>
      at === 0
        ? {
            ...claim,
            sources: [{ label: "E2", quote: "We chase every unpaid invoice for 120+ brands" }],
          }
        : claim,
    ),
  };
};

describe("angles in the research run", () => {
  it("AC-F040-1 writes each contact's angle as validated JSON whose claims point to the evidence the run stores", async () => {
    const setUp = await angleSetUp();
    script(cleanAngle());
    const { params, output } = await researched(setUp);
    expect(output).toEqual({ status: "completed", reason: null });
    const { rows, events } = await anglesOf(setUp);
    expect(rows).toHaveLength(1);
    const [angle] = rows;
    const offer = `${String(setUp.offerId)}/v1`;
    expect(angle).toMatchObject({
      contactId: setUp.contactId,
      runId: params.runId,
      personaVersion: setUp.persona.version,
      offerId: setUp.offerId,
      offerVersion: 1,
      status: "ready",
      reason: null,
      useCase: "Automate reminders for a large book of monthly retainer invoices.",
      pain: "A billing hire suggests reminders are sent by hand today.",
      subject: "Reminders for 120+ retainers",
      attempts: 1,
      failedChecks: [],
      provider: "workers-ai",
      promptVersion: ANGLE_PROMPT_VERSION,
    });
    expect(angle?.template).toEqual({
      subject: "{{ai:subject}}",
      body: "Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:bridge}}\n\n{{ai:ask}}",
    });
    expect(angle?.body).toMatch(/^Hi Daniel,\n\nNorthwind runs monthly retainers/);
    expect(Object.keys(angle?.slots ?? {})).toEqual(["subject", "opener", "bridge", "ask"]);
    expect(angle?.claims.map((claim) => claim.sources.map((source) => source.id))).toEqual([
      [`${setUp.companyId}/research/1/evidence/2`],
      [`${setUp.companyId}/research/1/evidence/1`],
      [`${offer}/value_prop/1`],
      [`${offer}/one_liner`],
    ]);
    // Every cited snippet is in the evidence row the run stored under that id.
    const stored = await db()
      .forWorkspace(setUp.workspaceId)
      .select(evidenceTable, {
        where: eq(evidenceTable.companyId, setUp.companyId),
        orderBy: [asc(evidenceTable.rank)],
      });
    for (const claim of angle?.claims.filter((each) => each.about === "prospect") ?? [])
      for (const source of claim.sources) {
        const rank = Number(source.id.split("/").at(-1));
        expect(stored.find((row) => row.rank === rank)?.snippet).toContain(source.quote);
      }
    expect(events).toEqual([
      {
        payload: {
          contactId: setUp.contactId,
          companyId: setUp.companyId,
          personaId: setUp.persona.id,
          personaVersion: setUp.persona.version,
          runId: params.runId,
          status: "ready",
          attempts: 1,
          reason: null,
          failedChecks: [],
          attemptChecks: [[]],
        },
        actor: setUp.persona.actor,
        correlationId: params.correlationId,
      },
    ]);
  });

  it("CL-AI-04 quotes the company's words and the contact as untrusted data, and names the offer's facts", async () => {
    const setUp = await angleSetUp();
    script(cleanAngle());
    await researched(setUp);
    const [call] = angleCalls();
    expect(call?.prompt).toMatch(
      /<untrusted label="company">[^<]*E1: Now hiring: Billing Coordinator\./,
    );
    expect(call?.prompt).toMatch(/<untrusted label="contact">[^<]*Title: Operations Director/);
    expect(call?.prompt).toContain(`F1: InvoiceBot sends payment reminders`);
    expect(call?.prompt).toContain("AI slots to write: subject, opener, bridge, ask");
    expect(call?.prompt).toContain("at most 120 words and 0 links");
  });

  it("AC-F040-2 a fabricated quote is written once more with the failed check named, then passes", async () => {
    const setUp = await angleSetUp();
    script(fabricated(), cleanAngle());
    await researched(setUp);
    const calls = angleCalls();
    expect(calls).toHaveLength(2);
    expect(calls[1]?.prompt).toContain("quote_not_found: claim 1: the words quoted are not in E2");
    const { rows, events } = await anglesOf(setUp);
    expect(rows[0]).toMatchObject({ status: "ready", attempts: 2, failedChecks: [] });
    expect(events.map((event) => event.payload["attempts"])).toEqual([2]);
  });

  it("CR-173 an email without full stops is written once more, and what the first try failed is kept", async () => {
    const setUp = await angleSetUp();
    const answer = cleanAngle();
    const slots = answer.slots.map(({ name, text }) => ({ name, text: text.replace(/[.?]$/, "") }));
    script({ ...answer, slots }, answer);
    await researched(setUp);
    expect(angleCalls()[1]?.prompt).toContain("sentence_incomplete: The opener does not end");
    const { rows, events } = await anglesOf(setUp);
    expect(rows[0]).toMatchObject({ status: "ready", attempts: 2, failedChecks: [] });
    expect(rows[0]?.attemptChecks?.map((tried) => tried.map((failure) => failure.check))).toEqual([
      ["sentence_incomplete", "sentence_incomplete", "sentence_incomplete"],
      [],
    ]);
    expect(events[0]?.payload["attemptChecks"]).toEqual([["sentence_incomplete"], []]);
  });

  it("AC-F040-2 a fabrication that survives the regeneration is flagged for a person, never ready", async () => {
    const setUp = await angleSetUp();
    script(fabricated(), fabricated());
    const { output } = await researched(setUp);
    expect(output).toEqual({ status: "completed", reason: null });
    expect(angleCalls()).toHaveLength(2);
    const { rows, events } = await anglesOf(setUp);
    expect(rows[0]).toMatchObject({
      status: "flagged",
      reason: "check_failed",
      attempts: 2,
      failedChecks: [
        { check: "quote_not_found", detail: "claim 1: the words quoted are not in E2" },
      ],
    });
    expect(events[0]?.payload).toMatchObject({
      status: "flagged",
      reason: "check_failed",
      failedChecks: ["quote_not_found"],
    });
  });

  it("AC-F040-3 a first email over the workspace's lint never reaches review ready", async () => {
    const setUp = await angleSetUp();
    await setSection(setUp.workspaceId, "sending", {
      ...sendingSection.defaults,
      firstEmailMaxWords: 30,
    });
    script(cleanAngle(), cleanAngle());
    await researched(setUp);
    expect(angleCalls()[0]?.prompt).toContain("at most 30 words");
    const { rows } = await anglesOf(setUp);
    expect(rows[0]).toMatchObject({ status: "flagged", reason: "check_failed", attempts: 2 });
    expect(rows[0]?.failedChecks.map((failure) => failure.check)).toEqual(["too_many_words"]);
  });

  it("CL-AI-03 an answer out of shape twice flags the angle with no text, and research still completes", async () => {
    const setUp = await angleSetUp();
    server.reply({ content: angleExtraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
    server.reply({ match: ANGLE_PROMPT, content: { use_case: "" }, times: 2 });
    const { output } = await researched(setUp);
    expect(output).toEqual({ status: "completed", reason: null });
    expect(angleCalls()).toHaveLength(2);
    const { rows, events } = await anglesOf(setUp);
    expect(rows[0]).toMatchObject({
      status: "flagged",
      reason: "invalid_output",
      attempts: 0,
      useCase: null,
      body: null,
      claims: [],
    });
    expect(events[0]?.payload).toMatchObject({ status: "flagged", reason: "invalid_output" });
  });

  it("AC-F040-1 no angle is written for a company fit scoring rejected, or for thin research", async () => {
    const rejected = await angleSetUp();
    server.reply({ content: angleExtraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(20, "No sign of retainers.") });
    await researched(rejected);
    expect(angleCalls()).toEqual([]);
    expect((await anglesOf(rejected)).rows).toEqual([]);
    const thin = await angleSetUp();
    web.block(thin.domain, 403);
    await researched(thin);
    expect(server.calls.filter((call) => ANGLE_PROMPT.test(call.prompt))).toEqual([]);
    expect((await anglesOf(thin)).rows).toEqual([]);
  });

  it("CL-EVENT-03 the step run again for the same run writes nothing and emits nothing more", async () => {
    const setUp = await angleSetUp();
    script(cleanAngle());
    const { params } = await researched(setUp);
    const again = await writeAnglesInRun(researchContextOn(env, params), params, {
      run: 1,
      thin: false,
      brief: "Anything",
      evidence: [
        {
          rank: 1,
          sourceUrl: "https://northwindstudio.example/careers",
          pageTitle: "Careers",
          snippet: "Now hiring: Billing Coordinator.",
          supports: "signals",
          capturedAt: 0,
          pageHash: "0".repeat(64),
        },
      ],
    });
    expect(again).toEqual({ written: 0, ready: 0 });
    expect(angleCalls()).toHaveLength(1);
    const { rows, events } = await anglesOf(setUp);
    expect(rows).toHaveLength(1);
    expect(events).toHaveLength(1);
  });
});
