// T-048: evidence is kept only when it appears in the stored page (AC-F037-3),
// and ranked best first.
import { RESEARCH_EVIDENCE_MAX, RESEARCH_SNIPPET_MAX_CHARACTERS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { appearsIn, snippetOf, verifiedEvidence, type SourcePage } from "./evidence.ts";

const PAGE: SourcePage = {
  number: 1,
  url: "https://northwind.example/careers",
  title: "Careers",
  text: "Careers\nNow hiring: Billing Coordinator.\nWe run monthly   retainers for 120+ brands.",
  hash: "a".repeat(64),
  fetchedAt: 1000,
};

describe("evidence", () => {
  it("AC-F037-3 keeps a snippet only when it appears word for word in its stored page, with its source, time and page hash", () => {
    const kept = verifiedEvidence(
      {
        evidence: [
          { page: 1, quote: "“Now hiring: Billing Coordinator.”", supports: "hiring" },
          { page: 1, quote: "Now hiring: Billing Coordinators", supports: "hiring" },
          { page: 2, quote: "Now hiring", supports: "hiring" },
          { page: 1, quote: "now hiring: billing coordinator.", supports: "hiring" },
          { page: 1, quote: "", supports: "hiring" },
        ],
      },
      [PAGE],
      [],
    );
    expect(kept).toEqual([
      {
        rank: 1,
        sourceUrl: PAGE.url,
        pageTitle: "Careers",
        snippet: "Now hiring: Billing Coordinator.",
        supports: "hiring",
        capturedAt: 1000,
        pageHash: PAGE.hash,
      },
    ]);
  });

  it("AC-F037-3 folds whitespace, drops repeats and snippets longer than RESEARCH_SNIPPET_MAX_CHARACTERS", () => {
    expect(snippetOf("  monthly\n retainers ")).toBe("monthly retainers");
    expect(appearsIn("monthly retainers", PAGE.text)).toBe(true);
    const long = { ...PAGE, text: "x".repeat(RESEARCH_SNIPPET_MAX_CHARACTERS + 1) };
    expect(
      verifiedEvidence(
        { evidence: [{ page: 1, quote: long.text, supports: "summary" }] },
        [long],
        [],
      ),
    ).toEqual([]);
    const twice = { page: 1, quote: "monthly retainers", supports: "summary" as const };
    expect(verifiedEvidence({ evidence: [twice, twice] }, [PAGE], [])).toHaveLength(1);
  });

  it("ranks snippets that name the persona's terms or back its signals first, and keeps at most RESEARCH_EVIDENCE_MAX", () => {
    const ranked = verifiedEvidence(
      {
        evidence: [
          { page: 1, quote: "Careers", supports: "summary" },
          { page: 1, quote: "120+ brands", supports: "who_they_serve" },
          { page: 1, quote: "Billing Coordinator", supports: "signals" },
          { page: 1, quote: "monthly retainers", supports: "who_they_serve" },
        ],
      },
      [PAGE],
      ["Monthly retainers"],
    );
    expect(ranked.map((item) => [item.rank, item.snippet])).toEqual([
      [1, "Billing Coordinator"],
      [2, "monthly retainers"],
      [3, "Careers"],
      [4, "120+ brands"],
    ]);
    const words = PAGE.text.split(/\s+/).filter((word) => word !== "");
    const many = verifiedEvidence(
      { evidence: words.map((quote) => ({ page: 1, quote, supports: "summary" as const })) },
      [PAGE],
      [],
    );
    expect(many.length).toBeLessThanOrEqual(RESEARCH_EVIDENCE_MAX);
  });
});
