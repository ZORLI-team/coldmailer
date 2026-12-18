/**
 * The largest request body any route reads (CR-139): REQUEST_BODY_MAX_BYTES,
 * checked from Content-Length and while the body streams, so a public route
 * never reads an oversized body before its own checks. A longer body is
 * `request.too_large` (413).
 */
import { REQUEST_BODY_MAX_BYTES } from "@ce/core/constants";
import { AppError, defineErrorCode } from "@ce/core/errors";
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

export const BODY_LIMIT_ERRORS = Object.freeze({
  tooLarge: defineErrorCode("request.too_large", {
    kind: "permanent",
    status: 413,
    description: "The request body is longer than the API accepts.",
  }),
});

export function bodyLimitMiddleware(maxSize = REQUEST_BODY_MAX_BYTES): MiddlewareHandler {
  return bodyLimit({
    maxSize,
    onError: () => {
      throw new AppError(BODY_LIMIT_ERRORS.tooLarge, { details: { maxBytes: maxSize } });
    },
  });
}
