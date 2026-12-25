/**
 * The legal pages (CR-190), published from docs/legal/ so they change in the
 * same commit as the product they describe (AC-F054-2). Fills in the
 * `{{...}}` values and points links between the files at their pages.
 */
import { BRAND } from "@ce/brand";
import { LEGAL_DETAILS, variable, type Variables } from "./details.ts";
import { policyNumber } from "./policy.ts";

/** Every legal page: its file in docs/legal/, its path on the site and its name in the footer. */
export const LEGAL_PAGES = [
  {
    file: "privacy-policy.md",
    slug: "privacy",
    title: "Privacy policy",
    description: "What the service stores about users and the people they write to, and why.",
  },
  {
    file: "terms-of-service.md",
    slug: "terms",
    title: "Terms of service",
    description: "The agreement between the hosted service and the businesses that use it.",
  },
  {
    file: "acceptable-use-policy.md",
    slug: "acceptable-use",
    title: "Acceptable use policy",
    description:
      "Who you may email through the service, what each email must have and what is banned.",
  },
] as const;

const VALUE = /\{\{(\w+)\}\}/g;

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** One `{{name}}` as HTML: an operator's detail, a brand value or a policy number. */
function valueOf(name: string, policy: Map<string, string>, variables: Variables): string {
  if (name === "product") return escapeHtml(BRAND.name);
  if (name === "repository") return BRAND.repositoryUrl;
  if (!(name in LEGAL_DETAILS)) return String(policyNumber(policy, name));
  const detail = LEGAL_DETAILS[name as keyof typeof LEGAL_DETAILS];
  const value = variable(detail.variable, variables);
  if (value === undefined)
    return `<strong data-missing="${detail.variable}">${detail.gap}</strong>`;
  const text = escapeHtml(value);
  return name === "email" ? `<a href="mailto:${text}">${text}</a>` : text;
}

/** A legal file's rendered HTML, ready for its page. */
export function legalHtml(
  html: string,
  policy: Map<string, string>,
  variables: Variables = process.env,
): string {
  const linked = LEGAL_PAGES.reduce(
    (text, page) => text.replaceAll(`href="${page.file}"`, `href="/${page.slug}/"`),
    // Astro's Markdown encodes the brackets of a value inside a link.
    html.replaceAll("%7B%7B", "{{").replaceAll("%7D%7D", "}}"),
  );
  return (
    linked
      .replace(VALUE, (_, name: string) => valueOf(name, policy, variables))
      // Keyboard users can scroll a table wider than the page (CL-UI-05).
      .replaceAll("<table>", '<table tabindex="0">')
  );
}
