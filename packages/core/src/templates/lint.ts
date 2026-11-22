/**
 * The first-email content lint (AC-F024-3): a sequence's first email may
 * have at most FIRST_EMAIL_MAX_WORDS words and FIRST_EMAIL_MAX_LINKS links
 * (workspace-scoped; the workspace's own values are passed in). It reads
 * the body the prospect reads above the signature. A word is a run of
 * non-space characters with a letter or digit in it; a link is a web
 * address (`http://`, `https://`, `www.`) or a `mailto:` address.
 */
import { FIRST_EMAIL_MAX_LINKS, FIRST_EMAIL_MAX_WORDS } from "../constants/index.ts";
import { AppError } from "../errors/index.ts";
import { TEMPLATE_ERRORS } from "./errors.ts";

export interface LintLimits {
  readonly maxWords: number;
  readonly maxLinks: number;
}

export const DEFAULT_LINT_LIMITS: LintLimits = Object.freeze({
  maxWords: FIRST_EMAIL_MAX_WORDS,
  maxLinks: FIRST_EMAIL_MAX_LINKS,
});

export type LintIssue =
  | { readonly code: "too_many_words"; readonly found: number; readonly limit: number }
  | { readonly code: "too_many_links"; readonly found: number; readonly limit: number };

export interface LintResult {
  readonly ok: boolean;
  readonly words: number;
  readonly links: number;
  readonly issues: readonly LintIssue[];
}

const LINK = /\b(?:https?:\/\/|www\.|mailto:)[^\s<>"')\]]+/gi;
const WORDY = /[\p{L}\p{N}]/u;

export function countLinks(text: string): number {
  return text.match(LINK)?.length ?? 0;
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((token) => WORDY.test(token)).length;
}

/** The lint's findings for a first email's body (without the signature). */
export function lintFirstEmail(text: string, limits: LintLimits = DEFAULT_LINT_LIMITS): LintResult {
  const words = countWords(text);
  const links = countLinks(text);
  const issues: LintIssue[] = [];
  if (words > limits.maxWords)
    issues.push({ code: "too_many_words", found: words, limit: limits.maxWords });
  if (links > limits.maxLinks)
    issues.push({ code: "too_many_links", found: links, limit: limits.maxLinks });
  return { ok: issues.length === 0, words, links, issues };
}

/** Throws `template.lint_failed`, naming each limit passed, when the first email fails the lint. */
export function assertFirstEmailLint(text: string, limits: LintLimits = DEFAULT_LINT_LIMITS): void {
  const result = lintFirstEmail(text, limits);
  if (result.ok) return;
  throw new AppError(TEMPLATE_ERRORS.lintFailed, {
    details: {
      issues: result.issues.map((issue) => issue.code),
      words: result.words,
      maxWords: limits.maxWords,
      links: result.links,
      maxLinks: limits.maxLinks,
    },
  });
}
