import { isSecretKey, maskText, REDACTED } from "../masking/index.ts";
import type { ErrorCode, FailureKind } from "./types.ts";

type SafeScalar = string | number | boolean | null;

/** Details are flat, primitive and masked: safe to log and to return to a client. */
export type SafeDetail = SafeScalar | readonly SafeScalar[];
export type ErrorDetails = Readonly<Record<string, SafeDetail>>;

export interface AppErrorOptions {
  details?: Record<string, SafeDetail>;
  /** A safe sentence replacing the code's description. Masked like details. */
  message?: string;
  cause?: unknown;
}

export interface AppErrorJson {
  code: string;
  kind: FailureKind;
  message: string;
  details: ErrorDetails;
}

function maskScalar(value: SafeScalar): SafeScalar {
  return typeof value === "string" ? maskText(value) : value;
}

function safeDetails(details: Record<string, SafeDetail> | undefined): ErrorDetails {
  const safe: Record<string, SafeDetail> = {};
  for (const [key, value] of Object.entries(details ?? {})) {
    if (isSecretKey(key) && typeof value === "string") safe[key] = REDACTED;
    else safe[key] = Array.isArray(value) ? value.map(maskScalar) : maskScalar(value as SafeScalar);
  }
  return Object.freeze(safe);
}

/** The one error type the product throws (CL-CODE-05). */
export class AppError extends Error {
  override readonly name = "AppError";
  readonly code: string;
  readonly kind: FailureKind;
  readonly status: number;
  readonly details: ErrorDetails;

  constructor(errorCode: ErrorCode, options: AppErrorOptions = {}) {
    super(maskText(options.message ?? errorCode.description), { cause: options.cause });
    this.code = errorCode.code;
    this.kind = errorCode.kind;
    this.status = errorCode.status;
    this.details = safeDetails(options.details);
  }

  get retryable(): boolean {
    return this.kind === "retryable";
  }

  /** What may leave the process: no cause, no stack. */
  toJSON(): AppErrorJson {
    return { code: this.code, kind: this.kind, message: this.message, details: this.details };
  }
}
