/** How a failure is handled: retried, acknowledged with a follow-up event, or dead-lettered. */
export type FailureKind = "retryable" | "permanent" | "poison";

export const FAILURE_KINDS: readonly FailureKind[] = Object.freeze([
  "retryable",
  "permanent",
  "poison",
]);

export interface ErrorCode<Code extends string = string> {
  /** Stable, dotted, snake_case: `area.what_happened`. */
  readonly code: Code;
  readonly kind: FailureKind;
  /** The HTTP status the API answers with. */
  readonly status: number;
  /** A safe, fixed sentence: the default error message. */
  readonly description: string;
}
