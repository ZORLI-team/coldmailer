/**
 * `@ce/adapters/discovery`: the DiscoveryAdapter interface, its error codes,
 * the shared domain rule and the installed discovery adapters (Exa). The
 * contract suite lives in `./contract/` and is imported by contract tests
 * only.
 */
export { normalizeDomain } from "./domain.ts";
export { DISCOVERY_ERRORS, type DiscoveryErrorCode } from "./errors.ts";
export * from "./exa/index.ts";
export type {
  DiscoveredCompany,
  DiscoveryAdapter,
  DiscoveryAdapterContext,
  DiscoveryQuery,
} from "./types.ts";
