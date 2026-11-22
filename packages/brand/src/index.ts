/**
 * The brand every app reads (CR-120): `BRAND` is `config.ts`. Edit config.ts
 * to rebrand; read docs/self-hosting/branding.md first. `brandProblems`
 * checks it: the app's and the site's builds (build.js) and this package's
 * tests fail on a mistyped value, so pages never carry the check itself.
 */
import { brandConfig, type BrandConfig } from "./config.ts";

export type { BrandConfig } from "./config.ts";
export { DEFAULT_RESOURCE_PREFIX } from "./identifiers.ts";

const SLUG = /^[a-z][a-z0-9-]*[a-z0-9]$/;
const LINE_MAX = 200;

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Every problem with `config`, in plain words; an empty list when it is valid. */
export function brandProblems(config: BrandConfig): string[] {
  const problems: string[] = [];
  const line = (key: keyof BrandConfig, value: string, optional = false) => {
    if (!optional && value.trim().length === 0) problems.push(`${key} is empty`);
    if (value.length > LINE_MAX) problems.push(`${key} is longer than ${String(LINE_MAX)} characters`);
    if (/[\n<>]/.test(value)) problems.push(`${key} has a line break or an angle bracket`);
  };
  line("name", config.name);
  line("mark", config.mark, true);
  line("tagline", config.tagline);
  line("description", config.description);
  if (!SLUG.test(config.slug))
    problems.push("slug must be lowercase letters, digits and hyphens, starting with a letter");
  if (!isHttpsUrl(config.repositoryUrl)) problems.push("repositoryUrl must be an https address");
  if (config.repositoryUrl.endsWith("/")) problems.push("repositoryUrl must not end with /");
  if (!/^[\w./-]+$/.test(config.docsBranch)) problems.push("docsBranch is not a branch name");
  if (config.siteUrl !== null && !isHttpsUrl(config.siteUrl))
    problems.push("siteUrl must be an https address or null");
  return problems;
}

/** The brand. */
export const BRAND: BrandConfig = Object.freeze({ ...brandConfig });

/** The address of a file in the repository's docs branch, such as `docs/self-hosting/README.md`. */
export function docsUrl(path: string): string {
  return `${BRAND.repositoryUrl}/blob/${BRAND.docsBranch}/${path.replace(/^\//, "")}`;
}
