import { describe, expect, it } from "vitest";
import { FIRST_EMAIL_MAX_LINKS, FIRST_EMAIL_MAX_WORDS } from "../constants/index.ts";
import { AppError } from "../errors/index.ts";
import {
  assertFirstEmailLint,
  countLinks,
  countWords,
  lintFirstEmail,
  TEMPLATE_ERRORS,
  templateInputSchema,
  withoutSignature,
  withSignature,
} from "./index.ts";

function words(count: number): string {
  return Array.from({ length: count }, (_, index) => `word${String(index)}`).join(" ");
}

describe("the first-email lint", () => {
  it("AC-F024-3 passes at FIRST_EMAIL_MAX_WORDS words and fails one word above", () => {
    expect(lintFirstEmail(words(FIRST_EMAIL_MAX_WORDS)).ok).toBe(true);
    const over = lintFirstEmail(words(FIRST_EMAIL_MAX_WORDS + 1));
    expect(over.ok).toBe(false);
    expect(over.issues).toEqual([
      { code: "too_many_words", found: FIRST_EMAIL_MAX_WORDS + 1, limit: FIRST_EMAIL_MAX_WORDS },
    ]);
  });

  it("AC-F024-3 fails above FIRST_EMAIL_MAX_LINKS links", () => {
    const text = "Hi Priya, see https://example.com/case-study or www.example.com.";
    expect(countLinks(text)).toBe(2);
    const result = lintFirstEmail(text);
    expect(result.ok).toBe(FIRST_EMAIL_MAX_LINKS >= 2);
    expect(result.issues).toEqual([
      { code: "too_many_links", found: 2, limit: FIRST_EMAIL_MAX_LINKS },
    ]);
    expect(countLinks("write to mailto:sam@example.com or http://example.com")).toBe(2);
    expect(lintFirstEmail("Hi Priya, no links at all.").ok).toBe(true);
  });

  it("AC-F024-3 a workspace's own limits apply, and a failure names what to fix", () => {
    const text = "Read https://example.com today";
    expect(lintFirstEmail(text, { maxWords: 10, maxLinks: 1 }).ok).toBe(true);
    let caught: unknown = null;
    try {
      assertFirstEmailLint(text, { maxWords: 2, maxLinks: 0 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppError);
    const error = caught as AppError;
    expect(error.code).toBe(TEMPLATE_ERRORS.lintFailed.code);
    expect(error.details).toEqual({
      issues: ["too_many_words", "too_many_links"],
      words: 3,
      maxWords: 2,
      links: 1,
      maxLinks: 0,
    });
  });

  it("T-030 counts words with letters or digits, not punctuation or spacing", () => {
    expect(countWords("  Hi Priya —\n\nquick question: 2 minutes?  ")).toBe(6);
    expect(countWords("")).toBe(0);
  });
});

describe("signatures and stored templates", () => {
  it("T-030 the signature goes below the body after the -- separator, and can be told apart", () => {
    const signed = withSignature("Hi Priya,\n\nThanks.\n\n", "Sam Rivera\nBrightside");
    expect(signed).toBe("Hi Priya,\n\nThanks.\n\n-- \nSam Rivera\nBrightside\n");
    expect(withoutSignature(signed)).toBe("Hi Priya,\n\nThanks.\n");
    expect(withSignature("Hi", null)).toBe("Hi");
    expect(withSignature("Hi", "   ")).toBe("Hi");
  });

  it("T-030 a stored template must have readable slots, a one-line subject and a body", () => {
    const valid = {
      name: "First touch",
      purpose: "first_email",
      subject: "{{company}}",
      body: "Hi",
    };
    expect(templateInputSchema.safeParse(valid).success).toBe(true);
    for (const change of [
      { subject: "Hi {{first name}}" },
      { subject: "two\nlines" },
      { body: "  " },
      { purpose: "newsletter" },
      { name: "" },
    ])
      expect(templateInputSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
