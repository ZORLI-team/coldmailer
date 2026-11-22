/**
 * The typed error every call and hook fails with (AC-F016-2). An answer in
 * the API's error format (`{ error: { code, kind, message, details,
 * correlationId } }`) keeps its AppError code and kind; the client adds its
 * own `client.*` codes for failures the API never answered.
 */
import type { FailureKind } from "@ce/core/errors";

export type ErrorDetail =
  string | number | boolean | null | readonly (string | number | boolean | null)[];

/** Codes the client itself reports, when no error answer came from the API. */
export const CLIENT_ERROR_CODES = Object.freeze({
  /** The request never got an answer: offline, DNS, CORS or a dropped connection. */
  networkFailed: "client.network_failed",
  /** An answer that is not JSON, or an error answer not in the API's format. */
  unexpectedResponse: "client.unexpected_response",
  /** A hook ran outside ApiClientProvider. */
  providerMissing: "client.provider_missing",
} as const);

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[keyof typeof CLIENT_ERROR_CODES];

/** The API's codes are `area.what_happened`; the client's own are listed above. */
export type ApiErrorCode = ClientErrorCode | (string & Record<never, never>);

export interface ApiErrorInit {
  readonly code: ApiErrorCode;
  readonly kind: FailureKind;
  readonly message: string;
  /** The HTTP status, or 0 when there was no answer. */
  readonly status: number;
  readonly details?: Readonly<Record<string, ErrorDetail>>;
  readonly correlationId?: string | null;
  readonly operationId?: string | null;
  readonly cause?: unknown;
}

export class ApiError extends Error {
  override readonly name = "ApiError";
  readonly code: ApiErrorCode;
  readonly kind: FailureKind;
  readonly status: number;
  readonly details: Readonly<Record<string, ErrorDetail>>;
  /** The id to find this request in the event explorer and logs. */
  readonly correlationId: string | null;
  readonly operationId: string | null;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.code = init.code;
    this.kind = init.kind;
    this.status = init.status;
    this.details = Object.freeze({ ...init.details });
    this.correlationId = init.correlationId ?? null;
    this.operationId = init.operationId ?? null;
  }

  /** Whether trying again later can succeed. */
  get retryable(): boolean {
    return this.kind === "retryable";
  }

  is(code: ApiErrorCode): boolean {
    return this.code === code;
  }
}

/** Narrows an unknown failure to an ApiError, optionally with one code. */
export function isApiError(value: unknown, code?: ApiErrorCode): value is ApiError {
  return value instanceof ApiError && (code === undefined || value.code === code);
}
