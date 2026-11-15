/**
 * Maps a failed answer to an ApiError (AC-F016-2). The body is parsed with
 * zod against the API's error format; anything else becomes
 * `client.unexpected_response`, retryable when the status says the server
 * or a limit was at fault.
 */
import type { FailureKind } from "@ce/core/errors";
import * as z from "zod/mini";
import { ApiError, CLIENT_ERROR_CODES } from "./api-error.ts";

const primitive = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const errorEnvelope = z.object({
  error: z.object({
    code: z.string().check(z.minLength(1)),
    kind: z.enum(["retryable", "permanent", "poison"]),
    message: z.string(),
    details: z.record(z.string(), z.union([primitive, z.array(primitive)])),
    correlationId: z.string(),
  }),
});

const REQUEST_TIMED_OUT = 408;
const TOO_MANY_REQUESTS = 429;
const FIRST_SERVER_ERROR = 500;

/** The kind of a failure the API did not describe, from its HTTP status. */
export function kindOfStatus(status: number): FailureKind {
  return status >= FIRST_SERVER_ERROR ||
    status === TOO_MANY_REQUESTS ||
    status === REQUEST_TIMED_OUT
    ? "retryable"
    : "permanent";
}

export interface FailedAnswer {
  readonly status: number;
  /** The parsed JSON body, or undefined when it was not JSON. */
  readonly body: unknown;
  /** The X-Correlation-Id the API answered with, if any. */
  readonly correlationId: string | null;
  readonly operationId: string;
}

export function errorFromAnswer(answer: FailedAnswer): ApiError {
  const parsed = errorEnvelope.safeParse(answer.body);
  if (parsed.success) {
    const { error } = parsed.data;
    return new ApiError({ ...error, status: answer.status, operationId: answer.operationId });
  }
  return new ApiError({
    code: CLIENT_ERROR_CODES.unexpectedResponse,
    kind: kindOfStatus(answer.status),
    message: `The API answered ${answer.status} in a form the app does not understand.`,
    status: answer.status,
    correlationId: answer.correlationId,
    operationId: answer.operationId,
  });
}
