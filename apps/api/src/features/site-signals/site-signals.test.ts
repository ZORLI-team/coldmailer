// CR-141: site signals. A research run reads the HTML of the pages it
// stored (no request of its own) for every catalog signal, keeps each
// observation, present or absent, puts the quotable present ones after the
// page's own evidence (CR-170), and the companies list filters by
// them. The angle prompt names a signal's evidence. Fake values only: the
// fake web, the fake model server, local D1 and R2.
import {
  RESEARCH_EVIDENCE_MAX,
  RESEARCH_SNIPPET_MAX_CHARACTERS,
  SITE_SIGNAL_EVIDENCE_MAX,
} from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { detectSiteSignals, SITE_SIGNAL_CODES } from "@ce/core/site-signals";
import { asc, eq, siteSignals } from "@ce/db";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  ANGLE_PROMPT,
  angleExtraction,
  angleSetUp,
  cleanAngle,
  db,
  FIT_PROMPT,
  fitAnswer,
  researched,
  server,
  useContacts,
  useResearch,
} from "../angles/fixtures/angles.ts";
import { angleContext } from "../angles/fixtures/context.ts";
import { checkAngle, failedChecks } from "../angles/check/checker.ts";
import { ANGLE_SYSTEM, angleUserMessage } from "../angles/prompts/angle-v4.ts";
import { member, send } from "../models/fixtures/models.ts";
import { CAREERS, SERVICES, web } from "../../workflows/research/fixtures/research.ts";
import { r2PageCache } from "../../workflows/research/fetch/cache.ts";
import type { Extraction } from "../../workflows/research/extract/extract.ts";
import { signalLabelOf, withSignalEvidence } from "../../workflows/research/signals.ts";
import { companyIn, researchOf } from "../../workflows/research/fixtures/research.ts";

useResearch();
useContacts();

const ADS_TAG = `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789"></script>`;
const HOME = `<!doctype html><html><head><title>Northwind Studio</title>${ADS_TAG}</head><body>
<nav><a href="/services">What we do</a> <a href="/careers">Join us</a></nav>
<h1>Northwind Studio</h1><p>We are a creative studio of about 60 people in Leeds and Austin.
Brands come to us for campaigns, design systems and launch films, and most of them stay for years.</p>
<p>Call us to book a meeting.</p></body></html>`;
const CAREERS_WITH_BOARD = CAREERS.replace(
  "</body>",
  `<p><a href="https://boards.greenhouse.io/northwind">See all roles</a></p></body>`,
);

/** The angle set-up, with Northwind's home page running Google Ads and its careers page linking Greenhouse. */
async function signalSetUp() {
  const setUp = await angleSetUp();
  web.site(setUp.domain, {
    pages: { "/": HOME, "/services": SERVICES, "/careers": CAREERS_WITH_BOARD },
  });
  server.reply({ content: angleExtraction() });
  server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
  server.reply({ match: ANGLE_PROMPT, content: cleanAngle() });
  const run = await researched(setUp);
  return { ...setUp, run };
}

async function signalRows(workspaceId: Id<"ws">, companyId: Id<"co">) {
  return await db()
    .forWorkspace(workspaceId)
    .select(siteSignals, {
      where: eq(siteSignals.companyId, companyId),
      orderBy: [asc(siteSignals.run), asc(siteSignals.code)],
    });
}

async function listed(workspaceId: Id<"ws">, query: string) {
  const response = await send("GET", `/v1/companies${query}`, member(workspaceId));
  expect(response.status).toBe(200);
  return await response.json<{ items: { id: string; signals: string[] }[] }>();
}

describe("site signals", () => {
  it("CR-141 a research run observes every catalog signal on its stored pages, with no request of its own, each present one quoted from the stored page", async () => {
    const { workspaceId, companyId, domain, run } = await signalSetUp();
    expect(run.output).toMatchObject({ status: "completed" });
    // Only the pages research reads anyway: no request for the job board or the ad tag.
    expect(web.pathsAsked(domain)).toEqual(["/robots.txt", "/", "/careers", "/services"]);

    const rows = await signalRows(workspaceId, companyId);
    expect(rows.map((row) => row.code).sort()).toEqual([...SITE_SIGNAL_CODES].sort());
    expect(rows.every((row) => row.run === 1 && row.runId === run.params.runId)).toBe(true);
    expect(rows.every((row) => row.pagesChecked === 3 && !row.rendered)).toBe(true);
    const present = rows.filter((row) => row.present);
    expect(present.map((row) => row.code).sort()).toEqual(["google_ads", "hiring_board"]);
    const ads = present.find((row) => row.code === "google_ads");
    expect(ads).toMatchObject({
      sourceUrl: `https://${domain}/`,
      pageTitle: "Northwind Studio",
      snippet: `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789">`,
    });
    const cache = r2PageCache(env.BLOBS, () => Date.now());
    for (const row of present) {
      const stored = await cache.stored(row.sourceUrl ?? "");
      expect(stored?.hash).toBe(row.pageHash);
      expect(stored?.fetchedAt).toBe(row.capturedAt);
      expect(stored?.html.replace(/\s+/g, " ")).toContain(row.snippet);
      expect(row.snippet?.length).toBeLessThanOrEqual(RESEARCH_SNIPPET_MAX_CHARACTERS);
    }
    const booking = rows.find((row) => row.code === "online_booking");
    expect(booking).toMatchObject({ present: false, snippet: null, sourceUrl: null });
  });

  it("CR-170 the page's own evidence comes first, a quotable signal follows it named as one, and an ad tag is neither offered nor asked for", async () => {
    const { workspaceId, companyId, domain } = await signalSetUp();
    const { evidence } = await researchOf(workspaceId, companyId);
    expect(evidence.map((item) => [item.rank, item.supports])).toEqual([
      [1, "signals"],
      [2, "who_they_serve"],
      [3, "signal:hiring_board"],
    ]);
    expect(evidence[2]).toMatchObject({
      sourceUrl: `https://${domain}/careers`,
      snippet: `<a href="https://boards.greenhouse.io/northwind">`,
    });
    const [call] = server.calls.filter((each) => ANGLE_PROMPT.test(each.prompt));
    expect(call?.prompt).toContain(
      `E3 (site signal: Hiring (links a job board), in the page's code): <a href="https://boards.greenhouse.io/northwind">`,
    );
    expect(call?.prompt).toContain("E1: Now hiring: Billing Coordinator.");
    expect(call?.prompt).not.toContain("AW-123456789");
    expect(call?.prompt).not.toMatch(/google ads/i);
    expect(ANGLE_SYSTEM).not.toMatch(/google ads|ad tag|open the email with it/i);
    expect(ANGLE_SYSTEM).toContain("Open the email with evidence about what the company sells");
    expect(ANGLE_SYSTEM).toContain("Use one only when it supports the pain you name");
  });

  it("CR-141 at most SITE_SIGNAL_EVIDENCE_MAX signals join the evidence, and a site builder never does", () => {
    expect(SITE_SIGNAL_EVIDENCE_MAX).toBeGreaterThan(0);
    expect(signalLabelOf("signal:google_ads")).toBe("Has a Google Ads tag");
    expect(signalLabelOf("signal:nope")).toBeNull();
    expect(signalLabelOf("signals")).toBeNull();
  });

  it("CR-170 a quotable signal keeps its place when the page's own evidence fills RESEARCH_EVIDENCE_MAX", () => {
    const own = Array.from({ length: RESEARCH_EVIDENCE_MAX }, (_, at) => ({
      rank: at + 1,
      sourceUrl: "https://northwindstudio.example/",
      pageTitle: null,
      snippet: `Quote ${String(at)}`,
      supports: "summary",
      capturedAt: 1,
      pageHash: "0".repeat(64),
    }));
    const extraction: Extraction = {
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
      evidence: own,
      pages: [],
      model: "fake",
      provider: "fake",
      promptVersion: "fake",
      thinReason: null,
    };
    const page = {
      url: "https://northwindstudio.example/",
      title: null,
      html: `${ADS_TAG}<a href="https://boards.greenhouse.io/northwind">Roles</a>`,
      hash: "0".repeat(64),
      fetchedAt: 1,
      rendered: false,
    };
    const { evidence } = withSignalEvidence(extraction, detectSiteSignals([page]));
    expect(evidence).toHaveLength(RESEARCH_EVIDENCE_MAX);
    expect(evidence[0]).toMatchObject({ rank: 1, snippet: "Quote 0" });
    expect(evidence.at(-1)).toMatchObject({
      rank: RESEARCH_EVIDENCE_MAX,
      supports: "signal:hiring_board",
    });
  });

  it("CR-141 the companies list filters by a signal seen or seen absent, and leaves out companies never researched", async () => {
    const { workspaceId, companyId } = await signalSetUp();
    const never = await companyIn(workspaceId, `never-${newId("co").slice(-6)}.example`, "Never");

    const all = await listed(workspaceId, "");
    expect(all.items.find((item) => item.id === companyId)?.signals.sort()).toEqual([
      "google_ads",
      "hiring_board",
    ]);
    expect(all.items.find((item) => item.id === never)?.signals).toEqual([]);

    const ids = async (query: string) =>
      (await listed(workspaceId, query)).items.map((item) => item.id);
    expect(await ids("?signal=google_ads")).toEqual([companyId]);
    expect(await ids("?signal=online_booking")).toEqual([]);
    expect(await ids("?withoutSignal=online_booking")).toEqual([companyId]);
    expect(await ids("?signal=google_ads&withoutSignal=online_booking")).toEqual([companyId]);
    expect(await ids("?signal=google_ads&withoutSignal=hiring_board")).toEqual([]);
    const unknown = await send("GET", "/v1/companies?signal=nope", member(workspaceId));
    expect(unknown.status).toBe(400);
  });

  it("CR-141 a company's signals are its latest run's observations; earlier runs stay as history", async () => {
    const { workspaceId, companyId, run } = await signalSetUp();
    // A later run that no longer saw the ad tag.
    const data = db();
    const later = (await signalRows(workspaceId, companyId)).map((row) => ({
      companyId,
      run: 2,
      runId: newId("cor"),
      code: row.code,
      present: row.code === "google_ads" ? false : row.present,
      sourceUrl: row.code === "google_ads" ? null : row.sourceUrl,
      pageTitle: row.code === "google_ads" ? null : row.pageTitle,
      snippet: row.code === "google_ads" ? null : row.snippet,
      capturedAt: row.code === "google_ads" ? null : row.capturedAt,
      pageHash: row.code === "google_ads" ? null : row.pageHash,
      pagesChecked: 3,
      rendered: false,
      observedAt: row.observedAt + 1,
    }));
    await data.batch(data.forWorkspace(workspaceId).insertMany(siteSignals, later));

    const ids = async (query: string) =>
      (await listed(workspaceId, query)).items.map((item) => item.id);
    expect(await ids("?signal=google_ads")).toEqual([]);
    expect(await ids("?withoutSignal=google_ads")).toEqual([companyId]);
    expect(await ids("?signal=hiring_board")).toEqual([companyId]);
    expect((await signalRows(workspaceId, companyId)).filter((row) => row.run === 1)).toHaveLength(
      SITE_SIGNAL_CODES.length,
    );
    expect(run.params.runId).not.toBe(later[0]?.runId);

    const response = await send("GET", `/v1/companies/${companyId}`, member(workspaceId));
    const company = await response.json<{
      siteSignals: { code: string; label: string; present: boolean; quote: string | null }[];
    }>();
    expect(company.siteSignals).toHaveLength(SITE_SIGNAL_CODES.length);
    expect(company.siteSignals.find((each) => each.code === "google_ads")).toMatchObject({
      present: false,
      label: "No Google Ads tag seen",
      quote: null,
    });
    expect(company.siteSignals.find((each) => each.code === "hiring_board")).toMatchObject({
      present: true,
      label: "Hiring (links a job board)",
      quote: `<a href="https://boards.greenhouse.io/northwind">`,
    });
  });

  it("CR-141 the checker accepts a claim that rests on a signal's code, and refuses words the code does not hold", () => {
    const signal = {
      label: "E1",
      id: "co_x/research/1/evidence/1",
      text: `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789">`,
      url: "https://northwindstudio.example/",
      title: "Northwind Studio",
      signal: "Has a Google Ads tag",
    };
    const context = angleContext({ evidence: [signal] });
    expect(angleUserMessage(context)).toContain(
      "E1 (site signal: Has a Google Ads tag, in the page's code): <script",
    );
    const answer = cleanAngle();
    const opener = "Saw you're running Google Ads.";
    const withOpener = (quote: string) => ({
      ...answer,
      slots: answer.slots.map((slot, at) =>
        at === 0 ? { ...slot, text: `${opener} ${slot.text}` } : slot,
      ),
      claims: [
        { text: opener, about: "prospect" as const, sources: [{ label: "E1", quote }] },
        ...answer.claims.filter((claim) => claim.about === "product"),
      ],
    });
    expect(failedChecks(checkAngle(withOpener("AW-123456789"), context).failures)).not.toContain(
      "quote_not_found",
    );
    expect(failedChecks(checkAngle(withOpener("running Google Ads"), context).failures)).toContain(
      "quote_not_found",
    );
  });
});
