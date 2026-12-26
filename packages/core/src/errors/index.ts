/**
 * `@ce/core/errors`: AppError, failure kinds and the error code registry
 * (AC-F003-2). Handlers throw AppError; the event runtime reads its kind.
 */
import { AppError } from "./app-error.ts";
import { CORE_ERRORS } from "./core-codes.ts";
import type { ErrorCode, FailureKind } from "./types.ts";

export { AppError, type AppErrorJson, type AppErrorOptions } from "./app-error.ts";
export type { ErrorDetails, SafeDetail } from "./app-error.ts";
export { defineErrorCode, findErrorCode, INVALID_ERROR_CODE, listErrorCodes } from "./codes.ts";
export { CORE_ERRORS } from "./core-codes.ts";
export { FAILURE_KINDS, type ErrorCode, type FailureKind } from "./types.ts";

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Whether the error is an AppError with this code, such as `CORE_ERRORS.notFound`. */
export function hasCode(error: unknown, code: ErrorCode): boolean {
  return isAppError(error) && error.code === code.code;
}

/** Whether the error is a `conflict`, such as a unique key another write took first. */
export function isConflict(error: unknown): boolean {
  return hasCode(error, CORE_ERRORS.conflict);
}

/**
 * Any thrown value as an AppError. Anything that is not already one becomes
 * `internal.unexpected`, which is retryable: an unknown failure (a dropped
 * connection, a runtime fault) is retried on RETRY_DELAYS_SECONDS and
 * dead-lettered when the retries run out.
 */
export function toAppError(error: unknown): AppError {
  return isAppError(error) ? error : new AppError(CORE_ERRORS.unexpected, { cause: error });
}

export function failureKindOf(error: unknown): FailureKind {
  return toAppError(error).kind;
}

export function isRetryable(error: unknown): boolean {
  return failureKindOf(error) === "retryable";
}
