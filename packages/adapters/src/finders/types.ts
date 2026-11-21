/**
 * What a finder adapter is (docs/ARCHITECTURE.md, Adapters; D-013): an
 * optional outside provider that names the likely address of one person at
 * a company's domain, asked only when the company's saved pages and the
 * domain's learned pattern found none (AC-F039-1). A finder runs only with
 * the workspace's own key and after the workspace turned it on, which the
 * API checks before it builds one through the registry's `finder` kind.
 * What it answers is checked like any other address before it is used.
 */

export interface FinderQuery {
  /** The company's domain, lower case. */
  readonly domain: string;
  readonly firstName: string;
  /** Null when only one name is known. */
  readonly lastName: string | null;
  readonly fullName: string;
}

/** The address a provider named. Untrusted: checked before it is used. */
export interface FoundAddress {
  /** Lower case, at the domain asked. */
  readonly address: string;
  /** The provider's own confidence from 0 to 100, or null when it gave none. */
  readonly confidence: number | null;
}

export interface FinderAdapter {
  /** The person's likely address, or null when the provider knows none; throws an AppError with a stable code when it cannot answer. */
  find(query: FinderQuery): Promise<FoundAddress | null>;
}

export interface FinderAdapterContext<Config = unknown> {
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  /** The workspace's own key for the provider, read from the vault. */
  readonly apiKey: string;
  /** HTTP; tests pass a fake's. */
  readonly fetch: typeof fetch;
}
