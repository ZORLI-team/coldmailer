/**
 * The pages the site publishes from the repository's own Markdown (AC-F054-2).
 * Only files listed here are published; everything else in docs/ stays off the
 * site. docs/legal/ in particular holds drafts awaiting a lawyer (CR-095), and
 * docs/plan/, docs/gates/ and docs/spikes/ are working notes for the build.
 */

/** One published page: where its Markdown lives and where it appears. */
export interface PublishedDoc {
  /** Path of the Markdown file from the repository root. */
  source: string;
  /** Site path without slashes, also the content entry id. */
  slug: string;
  /** Sidebar group the page belongs to. */
  group: DocGroup;
}

/** Sidebar groups, in the order the sidebar shows them. */
export const DOC_GROUPS = [
  "Start here",
  "Using the app",
  "Self-hosting",
  "Running an instance",
  "Project",
] as const;
export type DocGroup = (typeof DOC_GROUPS)[number];

/** Folders under docs/ that never reach the site, whatever the list below says. */
export const NEVER_PUBLISHED = ["docs/legal/", "docs/plan/", "docs/gates/", "docs/spikes/"];

/** Every published page, in sidebar order within its group. */
export const PUBLISHED_DOCS: readonly PublishedDoc[] = [
  { source: "docs/self-hosting/README.md", slug: "docs/self-hosting", group: "Self-hosting" },
  {
    source: "docs/self-hosting/buildbase.md",
    slug: "docs/self-hosting/buildbase",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/google.md",
    slug: "docs/self-hosting/google",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/domains.md",
    slug: "docs/self-hosting/domains",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/tracking-domains.md",
    slug: "docs/self-hosting/tracking-domains",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/connect-an-agent.md",
    slug: "docs/self-hosting/connect-an-agent",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/automatic-deploys.md",
    slug: "docs/self-hosting/automatic-deploys",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/upgrades.md",
    slug: "docs/self-hosting/upgrades",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/remove.md",
    slug: "docs/self-hosting/remove",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/branding.md",
    slug: "docs/self-hosting/branding",
    group: "Self-hosting",
  },
  {
    source: "docs/self-hosting/reference.md",
    slug: "docs/self-hosting/reference",
    group: "Self-hosting",
  },
  {
    source: "docs/guide/getting-started.md",
    slug: "docs/guide/getting-started",
    group: "Using the app",
  },
  {
    source: "docs/guide/working-with-your-agent.md",
    slug: "docs/guide/working-with-your-agent",
    group: "Using the app",
  },
  {
    source: "docs/guide/working-as-a-team.md",
    slug: "docs/guide/working-as-a-team",
    group: "Using the app",
  },
  { source: "docs/configuration.md", slug: "docs/configuration", group: "Running an instance" },
  { source: "docs/DOMAINS.md", slug: "docs/domains", group: "Running an instance" },
  {
    source: "docs/operations/restore.md",
    slug: "docs/operations/restore",
    group: "Running an instance",
  },
  { source: "docs/permissions.md", slug: "docs/permissions", group: "Running an instance" },
  { source: "CHANGELOG.md", slug: "changelog", group: "Project" },
];

/** The docs home page, written by the site rather than read from a file. */
export const DOCS_HOME_SLUG = "docs";

/** Site path of a published page, with the trailing slash the static build uses. */
export function pathOf(slug: string): string {
  return `/${slug}/`;
}

/** The published page for a repository path, if the site publishes it. */
export function publishedFor(source: string): PublishedDoc | undefined {
  if (NEVER_PUBLISHED.some((folder) => source.startsWith(folder))) return undefined;
  return PUBLISHED_DOCS.find((doc) => doc.source === source);
}
