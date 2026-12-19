// CR-141: personas use site signals. A persona lists signal codes it
// requires, excludes or boosts. Fit scoring turns away a company whose
// pages were read and lacked a required signal, or showed an excluded one,
// before any model call; each boosted signal the pages show adds
// SITE_SIGNAL_BOOST_POINTS to the model's score. A new version that leaves
// the rules out keeps the previous version's. Fake values only.
import { FIT_THRESHOLD_DEFAULT, SITE_SIGNAL_BOOST_POINTS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { CONTENT } from "../personas/fixtures/personas.ts";
import {
  extraction,
  fitAnswer,
  fitRecordOf,
  importedCompany,
  member,
  northwindDomain,
  northwindSite,
  provisionedWorkspace,
  researched,
  send,
  server,
  useResearch,
  web,
} from "../fit/fixtures/fit.ts";
import { CAREERS, HOME, SERVICES } from "../../workflows/research/fixtures/research.ts";

useResearch();

const FIT_PROMPT = /^The persona:/;
const PAGES = ["Careers page", "Services page"];

interface Rules {
  required?: string[];
  excluded?: string[];
  boosted?: string[];
  why?: string | null;
}

async function setUp(rules: Rules, site: "plain" | "hiring" = "plain") {
  const domain = northwindDomain();
  if (site === "plain") northwindSite(domain);
  else
    web.site(domain, {
      pages: {
        "/": HOME,
        "/services": SERVICES,
        "/careers": CAREERS.replace(
          "</body>",
          `<a href="https://boards.greenhouse.io/northwind">Roles</a></body>`,
        ),
      },
    });
  const { workspaceId } = await provisionedWorkspace();
  const companyId = await importedCompany(workspaceId, domain, { employees: 60 });
  const as = member(workspaceId);
  const response = await send("POST", "/v1/personas", as, {
    ...CONTENT,
    research: { ...CONTENT.research, pages: PAGES },
    siteSignals: { why: null, ...rules },
  });
  expect(response.status).toBe(201);
  const persona = {
    ...(await response.json<{ id: Id<"prs">; version: number }>()),
    actor: as.userId,
  };
  return { domain, workspaceId, companyId, persona, as };
}

const fitCalls = () => server.calls.filter((call) => FIT_PROMPT.test(call.prompt));

describe("persona site signal rules", () => {
  it("CR-141 a company whose pages lacked a required signal is turned away before the model", async () => {
    const run = await setUp({ required: ["google_ads"] });
    server.reply({ content: extraction() });
    await researched(run);
    const { row } = await fitRecordOf(run.workspaceId, run.companyId);
    expect(row).toMatchObject({
      status: "rejected",
      source: "rules",
      rule: "signal",
      score: null,
      reason: "No Google Ads tag seen on the 3 pages read, and the persona requires it.",
    });
    expect(fitCalls()).toHaveLength(0);
  });

  it("CR-141 a company whose pages showed an excluded signal is turned away", async () => {
    const run = await setUp({ excluded: ["hiring_board"] }, "hiring");
    server.reply({ content: extraction() });
    await researched(run);
    const { row } = await fitRecordOf(run.workspaceId, run.companyId);
    expect(row).toMatchObject({
      status: "rejected",
      rule: "signal",
      reason: "Hiring (links a job board), which the persona rules out.",
    });
  });

  it("CR-141 each boosted signal the pages show adds points to the model's score, and the reason says why", async () => {
    const run = await setUp({ boosted: ["hiring_board", "google_ads"] }, "hiring");
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(FIT_THRESHOLD_DEFAULT - 5) });
    await researched(run);
    const { row } = await fitRecordOf(run.workspaceId, run.companyId);
    expect(row).toMatchObject({
      status: "accepted",
      source: "model",
      score: FIT_THRESHOLD_DEFAULT - 5 + SITE_SIGNAL_BOOST_POINTS,
      reason: `Agency on monthly retainers, hiring billing. +${String(SITE_SIGNAL_BOOST_POINTS)} for Hiring (links a job board).`,
    });
    // The rules are not shown to the model.
    expect(fitCalls()[0]?.prompt).not.toContain("hiring_board");
  });

  it("CR-141 the persona answers its rules; a new version that leaves them out keeps them; a signal listed twice is refused", async () => {
    const run = await setUp({
      required: ["google_ads"],
      boosted: ["live_chat"],
      why: "Ad spend means budget.",
    });
    const { as } = run;
    const read = async () =>
      await (
        await send("GET", `/v1/personas/${run.persona.id}`, as)
      ).json<{
        version: number;
        siteSignals: Rules;
      }>();
    expect((await read()).siteSignals).toEqual({
      required: ["google_ads"],
      excluded: [],
      boosted: ["live_chat"],
      why: "Ad spend means budget.",
    });
    const saved = await send("PUT", `/v1/personas/${run.persona.id}`, as, {
      ...CONTENT,
      name: "Renamed",
      version: run.persona.version,
    });
    expect(saved.status).toBe(200);
    const after = await read();
    expect(after.version).toBe(run.persona.version + 1);
    expect(after.siteSignals.required).toEqual(["google_ads"]);

    const cleared = await send("PUT", `/v1/personas/${run.persona.id}`, as, {
      ...CONTENT,
      version: after.version,
      siteSignals: { required: [], excluded: [], boosted: [], why: null },
    });
    expect(cleared.status).toBe(200);
    expect((await read()).siteSignals.required).toEqual([]);

    const twice = await send("POST", "/v1/personas", as, {
      ...CONTENT,
      siteSignals: { required: ["google_ads"], excluded: ["google_ads"], why: null },
    });
    expect(twice.status).toBe(400);
    const unknown = await send("POST", "/v1/personas", as, {
      ...CONTENT,
      siteSignals: { required: ["nope"], why: null },
    });
    expect(unknown.status).toBe(400);
  });

  it("CR-141 a persona created without rules answers empty ones", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const created = await send("POST", "/v1/personas", as, CONTENT);
    const body = await created.json<{ siteSignals: Rules }>();
    expect(body.siteSignals).toEqual({ required: [], excluded: [], boosted: [], why: null });
  });
});
