/**
 * `@ce/adapters/finders`: the FinderAdapter interface, its error codes, the
 * shared address rule and the installed finder adapters (Hunter). The
 * contract suite lives in `./contract/` and is imported by contract tests
 * only.
 */
export { normalizeAddress } from "./address.ts";
export { FINDER_ERRORS, type FinderErrorCode } from "./errors.ts";
export * from "./hunter/index.ts";
export type { FinderAdapter, FinderAdapterContext, FinderQuery, FoundAddress } from "./types.ts";
