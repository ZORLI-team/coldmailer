/**
 * What a verifier adapter is (docs/ARCHITECTURE.md, Adapters; D-013): an
 * optional outside service that says whether a mailbox exists, asked after
 * the built-in checks (syntax, MX, the learned pattern) and only with the
 * workspace's own key, once the workspace turned it on (AC-F039-2). The
 * API checks both before it builds one through the registry's `verifier`
 * kind; its verdict replaces the built-in one.
 */

/** `risky` covers what the provider cannot settle: catch-all domains, unknown answers. */
export type VerifierVerdict = "valid" | "risky" | "invalid";

export interface Verification {
  readonly verdict: VerifierVerdict;
  /** The provider's own word for it, such as `catch-all`, or null. */
  readonly detail: string | null;
}

export interface VerifierAdapter {
  /** The provider's verdict on one address; throws an AppError with a stable code when it cannot answer. */
  verify(address: string): Promise<Verification>;
}

export interface VerifierAdapterContext<Config = unknown> {
  /** The adapter's settings, parsed with its manifest's config schema. */
  readonly config: Config;
  /** The workspace's own key for the provider, read from the vault. */
  readonly apiKey: string;
  /** HTTP; tests pass a fake's. */
  readonly fetch: typeof fetch;
}
