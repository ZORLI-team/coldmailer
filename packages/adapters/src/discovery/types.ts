/**
 * What a discovery adapter is (docs/ARCHITECTURE.md, Adapters; D-013): an
 * optional outside provider that suggests companies for a plain-language
 * search, such as "marketing agencies in Leeds on monthly retainers". Its
 * suggestions are only shown; a person imports the ones they want as a
 * domain list. A discovery adapter runs only with the workspace's own key
 * and after the workspace turned it on (AC-F036-3), which the API checks
 * before it builds one through the registry's `discovery` kind.
 */

export interface DiscoveryQuery {
  /** What to look for, in the person's words. */
  readonly text: string;
  /** Most companies wanted (at most DISCOVERY_RESULTS_MAX). */
  readonly limit: number;
}

/** One company a provider suggested. Untrusted text: shown escaped, never followed. */
export interface DiscoveredCompany {
  /** The page's title or the company's name, as the provider gave it; null when it gave none. */
  readonly name: string | null;
  /** Lower case, without `www.`. */
  readonly domain: string;
  /** The https address the provider pointed to. */
  readonly url: string;
}

export interface DiscoveryAdapter {
  /** Suggested companies, one per domain, at most `query.limit`; throws an AppError with a stable code when it cannot. */
  search(query: DiscoveryQuery): Promise<readonly DiscoveredCompany[]>;
}

export interface DiscoveryAdapterContext<Config = unknown> {
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  /** The workspace's own key for the provider, read from the vault. */
  readonly apiKey: string;
  /** HTTP; tests pass a fake's. */
  readonly fetch: typeof fetch;
}
