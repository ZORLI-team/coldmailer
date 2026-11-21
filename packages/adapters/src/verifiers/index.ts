/**
 * `@ce/adapters/verifiers`: the VerifierAdapter interface, its error codes
 * and the installed verifier adapters (ZeroBounce). The contract suite
 * lives in `./contract/` and is imported by contract tests only.
 */
export { VERIFIER_ERRORS, type VerifierErrorCode } from "./errors.ts";
export * from "./zerobounce/index.ts";
export type {
  Verification,
  VerifierAdapter,
  VerifierAdapterContext,
  VerifierVerdict,
} from "./types.ts";
