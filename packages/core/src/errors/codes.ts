/**
 * The error code registry. Each code is stable, names its failure kind and
 * the HTTP status the API answers with. Features add their own codes with
 * `defineErrorCode` in their own folders; a code can be defined only once.
 */

import { AppError } from "./app-error.ts";
import type { ErrorCode } from "./types.ts";

const CODE_FORMAT = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const registry = new Map<string, ErrorCode>();

/** Thrown when a code is malformed or defined twice, so it is registered by hand. */
export const INVALID_ERROR_CODE: ErrorCode<"internal.invalid_error_code"> = Object.freeze({
  code: "internal.invalid_error_code",
  kind: "permanent",
  status: 500,
  description: "An error code is malformed or defined twice.",
});
registry.set(INVALID_ERROR_CODE.code, INVALID_ERROR_CODE);

export function defineErrorCode<const Code extends string>(
  code: Code,
  spec: Omit<ErrorCode, "code">,
): ErrorCode<Code> {
  if (!CODE_FORMAT.test(code) || registry.has(code))
    throw new AppError(INVALID_ERROR_CODE, { details: { code } });
  const entry: ErrorCode<Code> = Object.freeze({ code, ...spec });
  registry.set(code, entry);
  return entry;
}

/** The registered entry for a code string, if any. */
export function findErrorCode(code: string): ErrorCode | undefined {
  return registry.get(code);
}

/** Every registered code, for documentation and the API error table. */
export function listErrorCodes(): readonly ErrorCode[] {
  return [...registry.values()];
}
