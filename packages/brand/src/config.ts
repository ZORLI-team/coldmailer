/**
 * The product's brand: the one place a self-hoster edits to rebrand or
 * white-label the app, the project site and the API (CR-120). Everything a
 * person reads that names the product comes from here; the logo is
 * `../assets/icon.svg` and the colours and type are the design tokens
 * (design/system/tokens.json). docs/self-hosting/branding.md walks through
 * it. Changing these values changes no stored data and no sent link: the
 * identifiers that must stay fixed are in identifiers.ts, not here.
 */
export const brandConfig: BrandConfig = {
  /** The product's name as people read it: titles, the wordmark, copy. */
  name: "Zorli",
  /** The superscript after the name in the wordmark ("Zorli¹": every claim
   * has a footnote, the brand's sign). Empty for none. */
  mark: "1",
  /** One short line under the wordmark (the site's footer). */
  tagline: "Cold email that cites its sources.",
  /** The meta description of the site and the docs. */
  description: "Open-source cold email that cites its sources, on your own Cloudflare account.",
  /**
   * The name machines read, lowercase letters, digits and hyphens: the MCP
   * server's name, the research crawler's user agent, export file names.
   */
  slug: "zorli",
  /** Where the source lives. Docs links point into its main branch. */
  repositoryUrl: "https://github.com/ZORLI-team/coldmailer",
  /** The branch the docs links read. */
  docsBranch: "main",
  /** The project site's public address, or null when it has none yet. */
  siteUrl: null,
};

export interface BrandConfig {
  readonly name: string;
  readonly mark: string;
  readonly tagline: string;
  readonly description: string;
  readonly slug: string;
  readonly repositoryUrl: string;
  readonly docsBranch: string;
  readonly siteUrl: string | null;
}
