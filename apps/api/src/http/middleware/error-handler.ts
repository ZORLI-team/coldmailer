/**
 * Maps any thrown value to a JSON error answer: an AppError keeps its code,
 * kind, status, masked message and details; anything else becomes
 * `internal.unexpected` with no detail. Causes and stacks never leave the
 * Worker. Server-side failures are logged with the correlation id, and so is
 * why a request was refused (CR-165), except for a visitor who is not signed in.
 */
import { AppError, CORE_ERRORS, toAppError, type AppErrorJson } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { maskText } from "@ce/core/masking";
import type { Context, ErrorHandler, NotFoundHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "../types.ts";

export interface ErrorBody {
  error: AppErrorJson & { correlationId: string };
}

const SERVER_ERROR_STATUS = 500;

/** Hono's own exceptions (a malformed JSON body, for example) are client input errors below 500. */
function fromHonoException(error: HTTPException): AppError {
  if (error.status < SERVER_ERROR_STATUS)
    return new AppError(CORE_ERRORS.invalidInput, { details: { status: error.status } });
  return new AppError(CORE_ERRORS.unexpected, { cause: error });
}

function asContentfulStatus(status: number): ContentfulStatusCode {
  return status as ContentfulStatusCode;
}

/**
 * For an unexpected failure only: what was thrown, by name and masked message
 * (secrets and addresses masked as in AppError), so the log says what broke.
 * Never sent to the caller.
 */
function causeOf(error: AppError): Record<string, string> {
  if (error.code !== CORE_ERRORS.unexpected.code) return {};
  const cause: unknown = error.cause;
  if (!(cause instanceof Error))
    return cause === undefined
      ? {}
      : { cause: typeof cause === "string" ? maskText(cause) : typeof cause };
  return { cause: `${cause.name}: ${maskText(cause.message)}` };
}

export function errorResponse(c: Context<AppEnv>, error: AppError): Response {
  const correlationId = c.get("correlationId") as string | undefined;
  const body: ErrorBody = { error: { ...error.toJSON(), correlationId: correlationId ?? "" } };
  return c.json(body, asContentfulStatus(error.status));
}

export const handleError: ErrorHandler<AppEnv> = (thrown, c) => {
  const error = thrown instanceof HTTPException ? fromHonoException(thrown) : toAppError(thrown);
  const failed = error.status >= SERVER_ERROR_STATUS;
  if (failed || error.code !== CORE_ERRORS.signedOut.code) {
    const logger =
      (c.get("logger") as AppEnv["Variables"]["logger"] | undefined) ??
      createLogger({ correlationId: newId("cor") });
    const level = failed ? "error" : "info";
    // The details are already masked (AppError) and are what the caller sees, so the
    // log can say which dependency check failed (for example BuildBase's code exchange).
    logger[level](failed ? "request failed" : "request refused", {
      code: error.code,
      kind: error.kind,
      status: error.status,
      details: error.details,
      ...causeOf(error),
    });
  }
  return errorResponse(c, error);
};

export const handleNotFound: NotFoundHandler<AppEnv> = (c) =>
  errorResponse(c, new AppError(CORE_ERRORS.notFound));
