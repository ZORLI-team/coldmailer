/**
 * Turns a repository Markdown file into a site page: its title from the first
 * `# ` heading, a description from the first paragraph, and relative links to
 * other Markdown files rewritten to their site paths (AC-F054-2).
 */
import { posix } from "node:path";
import { pathOf, publishedFor } from "./published-docs.ts";

/** A page's parts, ready for the docs collection. */
export interface PageParts {
  title: string;
  description: string;
  body: string;
}

const FENCE = /^(```|~~~)/;
const LINK = /(!?)\[([^\]]*)\]\(([^)\s]+)\)/g;
const OUTSIDE = /^([a-z][a-z0-9+.-]*:|#|\/)/i;

/** Splits a Markdown file into its title, description and the body under the title. */
export function pageParts(markdown: string, fallbackTitle: string): PageParts {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const titleAt = lines.findIndex((line) => line.startsWith("# "));
  const title = titleAt === -1 ? fallbackTitle : (lines[titleAt] ?? "").slice(2).trim();
  const rest = titleAt === -1 ? lines : lines.slice(titleAt + 1);
  return { title, description: firstParagraph(rest), body: rest.join("\n").trim() + "\n" };
}

/** The first paragraph of plain text, without Markdown marks. */
function firstParagraph(lines: string[]): string {
  const start = lines.findIndex((line) => /^[A-Za-z`*_[]/.test(line));
  if (start === -1) return "";
  const end = lines.findIndex((line, index) => index > start && line.trim() === "");
  return lines
    .slice(start, end === -1 ? undefined : end)
    .join(" ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*]/g, "")
    .trim();
}

/**
 * Rewrites relative links in `markdown` (read from `source`, a repository path)
 * so links to published files point at their pages, and links to files the site
 * does not publish become plain text. Code blocks are left alone.
 */
export function rewriteLinks(markdown: string, source: string): string {
  let inFence = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (FENCE.test(line.trimStart())) {
        inFence = !inFence;
        return line;
      }
      return inFence
        ? line
        : line.replace(LINK, (match, bang, text, target) =>
            rewriteOne(match, bang === "!", String(text), String(target), source),
          );
    })
    .join("\n");
}

function rewriteOne(
  match: string,
  isImage: boolean,
  text: string,
  target: string,
  source: string,
): string {
  if (OUTSIDE.test(target)) return match;
  const [file = "", hash] = target.split("#");
  const resolved = posix.normalize(posix.join(posix.dirname(source), file));
  if (isImage) return isScreenshot(resolved) ? `![${text}](/${resolved})` : match;
  const doc = publishedFor(resolved);
  if (!doc) return text;
  return `[${text}](${pathOf(doc.slug)}${hash ? `#${hash}` : ""})`;
}

/** The app's screenshots, which the site serves at their repository path (CR-126). */
export const SCREENSHOTS = "docs/screenshots/";

function isScreenshot(path: string): boolean {
  return path.startsWith(SCREENSHOTS) && path.endsWith(".png");
}

/**
 * Every app screenshot `markdown` (read from `source`) shows, as repository
 * paths, so the site serves each one where its page points (CR-126).
 */
export function screenshotsIn(markdown: string, source: string): string[] {
  return [...markdown.matchAll(LINK)]
    .filter((match) => match[1] === "!" && !OUTSIDE.test(match[3] ?? ""))
    .map((match) => posix.normalize(posix.join(posix.dirname(source), match[3] ?? "")))
    .filter(isScreenshot);
}

/**
 * Rendered HTML with every code block and table focusable, so keyboard users
 * can scroll the ones wider than the page (axe scrollable-region-focusable,
 * CL-UI-05).
 */
export function focusableScrollRegions(html: string): string {
  return html.replace(/<(pre|table)(?=[\s>])(?![^>]*\stabindex=)/g, '<$1 tabindex="0"');
}

/** A build-plan id: a task, feature, decision, change request, acceptance criterion or check. */
const PLAN_ID = String.raw`(?:CR-\d+|[TFD]-\d+|AC-F\d+-\d+|CL-[A-Z]+-\d+)`;
/** A parenthesis holding only plan ids, such as "(T-075, F-051)". */
const ID_ONLY = new RegExp(String.raw` ?\(${PLAN_ID}(?:(?:, | and |; |/)${PLAN_ID})*\)`, "g");
/** Plan ids leading a parenthesis that goes on, such as "(CR-123; every finding ...)". */
const ID_LEAD = new RegExp(String.raw`\(${PLAN_ID}(?:(?:, | and |/)${PLAN_ID})*(?:; |: |, )`, "g");
/** A decision named in passing, such as " (decision D-024)" or "Decision D-024: ". */
const DECISION = new RegExp(String.raw` ?\(decision ${PLAN_ID}\)|\bdecision ${PLAN_ID}, `, "gi");
/** A paragraph that opens with a decision, such as "Decision D-024: a deployment ...". */
const DECISION_START = new RegExp(String.raw`^Decision ${PLAN_ID}: (\p{Ll})`, "gmu");
/** Plan ids ending a parenthesis that says more first, such as "(AES-256-GCM, F-008)". */
const ID_TRAIL = new RegExp(String.raw`(?:, |; )${PLAN_ID}(?:, ${PLAN_ID})*\)`, "g");
/** Plan ids that start a list item, such as "- CR-123: ...". */
const ID_START = new RegExp(String.raw`^(\s*[-*] )${PLAN_ID}(?:, ${PLAN_ID})*: `, "gm");

/**
 * Takes the build plan's ids out of prose for the public site (CR-123,
 * UI-14): readers outside the project cannot look them up. Code blocks and
 * inline code are left alone.
 */
export function withoutInternalIds(markdown: string): string {
  let inFence = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (FENCE.test(line.trimStart())) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line
        .split(/(`[^`]*`)/)
        .map((part, at) =>
          at % 2 === 1
            ? part
            : part
                .replace(DECISION, "")
                .replace(DECISION_START, (_, first: string) => first.toUpperCase())
                .replace(ID_ONLY, "")
                .replace(ID_LEAD, "(")
                .replace(ID_TRAIL, ")")
                .replace(ID_START, "$1"),
        )
        .join("");
    })
    .join("\n");
}
