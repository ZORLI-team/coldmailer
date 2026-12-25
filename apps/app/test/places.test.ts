// CR-204: every reason the server can name has words here, so no one stands
// somewhere without the app saying why.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { whyCompany, whyPerson } from "../src/components/places/reasons.ts";
import {
  COMPANY_STAGES,
  COMPANY_TONE,
  companyStage,
  PERSON_STAGES,
  PERSON_TONE,
  personStage,
  type PersonStage,
} from "../src/components/places/stages.ts";
import { PAUSE_REASON, STOP_REASON } from "../src/routes/sequences/components/labels.ts";
import { formatMoment } from "../src/lib/format.ts";
import { person } from "./fixtures/people.ts";

const sourceOf = (path: string) =>
  readFileSync(join(import.meta.dirname, "../../../packages", path), "utf8");

/** The reasons written out in the SQL that decides a place, as `[stage, reason]`. */
const WRITTEN = [
  ...sourceOf("db/src/repository/places.ts").matchAll(/'([a-z_]+):([a-z_]*[a-z])'/g),
].map(([, stage, reason]) => [stage ?? "", reason ?? ""] as const);

/** The codes research names for this kind of end, from its catalog. */
function researchReasons(list: "RESEARCH_THIN_REASONS" | "RESEARCH_FAILURE_REASONS"): string[] {
  const catalog = sourceOf("core/src/events/research-catalog.ts");
  const block = catalog.slice(catalog.indexOf(`const ${list} =`)).split("] as const")[0] ?? "";
  return [...block.matchAll(/^ {2}"([a-z_]+)",$/gm)].map(([, code]) => code ?? "");
}

const isPersonStage = (stage: string): stage is PersonStage =>
  (PERSON_STAGES as readonly string[]).includes(stage);

describe("the words for where everyone stands (CR-204)", () => {
  it("CR-204 lists every stage the API has, so the counts add up", () => {
    // A tone is written for each of the API's stages, or the app does not compile.
    expect([...PERSON_STAGES].sort()).toEqual(Object.keys(PERSON_TONE).sort());
    expect([...COMPANY_STAGES].sort()).toEqual(Object.keys(COMPANY_TONE).sort());
  });

  it("CR-204 every reason a person can have reads as a sentence", () => {
    const people: (readonly [PersonStage, string | null])[] = [
      ...WRITTEN.flatMap(([stage, reason]) =>
        isPersonStage(stage) ? [[stage, reason] as const] : [],
      ),
      ...["ready", "flagged", "address_needed", "private_persona"].map(
        (reason) => ["in_review", reason] as const,
      ),
      ["paused", "campaign_draft"],
      ["paused", "campaign_paused"],
      ...Object.keys(PAUSE_REASON).map((reason) => ["paused", reason] as const),
      ...Object.keys(STOP_REASON).map((reason) => ["stopped", reason] as const),
      ["queued", null],
      ["in_sequence", null],
      ["finished", null],
    ];
    expect(new Set(people.map(([stage]) => stage)).size).toBeGreaterThanOrEqual(
      PERSON_STAGES.length - 1,
    );
    for (const [stage, reason] of people)
      expect(whyPerson(person({ stage, reason })), `${stage}:${reason ?? ""}`).toMatch(/^[A-Z]/);
    for (const stage of PERSON_STAGES) expect(personStage(stage)).toMatch(/^[A-Z]/);
  });

  it("CR-204 every reason a company can have reads as a sentence", () => {
    const companies = [
      ...["running", "queued", "waiting"].map((reason) => ["researching", reason] as const),
      ...[...researchReasons("RESEARCH_THIN_REASONS"), "thin", "unscored"].map(
        (reason) => ["needs_look", reason] as const,
      ),
      ...["size", "region", "disqualifier", "signal", "must_have", "score"].map(
        (reason) => ["not_a_fit", reason] as const,
      ),
      ...researchReasons("RESEARCH_FAILURE_REASONS").map((reason) => ["failed", reason] as const),
    ];
    expect(companies.length).toBeGreaterThanOrEqual(24);
    for (const [stage, reason] of companies)
      expect(whyCompany({ stage, reason }), `${stage}:${reason}`).toMatch(/^[A-Z]/);
    expect(whyCompany({ stage: "fits", reason: null })).toBeNull();
    expect(whyCompany({ stage: "failed", reason: "from_a_newer_api" })).toBeNull();
    for (const stage of COMPANY_STAGES) expect(companyStage(stage)).toMatch(/^[A-Z]/);
  });

  it("CR-204 says when the next email goes, what a due one waits for, and what got stuck", () => {
    const now = Date.UTC(2026, 11, 25, 9);
    const later = now + 60_000;
    const queued = person({ stage: "queued", reason: null, nextAt: later, enrollmentId: "enr_1" });
    const none = () => undefined;
    expect(whyPerson(queued, none, now)).toBe(
      `The first email is approved and goes from ${formatMoment(later)}`,
    );
    expect(whyPerson({ ...queued, nextAt: now }, none, now)).toBe(
      "The first email is approved and waits to be sent",
    );
    expect(whyPerson(queued, () => "Waits for the daily limit", now)).toBe(
      "Waits for the daily limit",
    );
    expect(whyPerson({ ...queued, stage: "in_sequence" }, none, now)).toBe(
      `The next email goes from ${formatMoment(later)}`,
    );
    expect(whyPerson({ ...queued, needsALook: true }, none, now)).toContain("got stuck");
    const left = person({ stage: "left_out", reason: "no_reason", detail: "No news to cite" });
    expect(whyPerson(left)).toBe("The agent found no good reason to write: No news to cite");
  });
});
