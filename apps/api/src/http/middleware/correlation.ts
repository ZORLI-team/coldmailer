/**
 * Correlation ids at the HTTP entry point (AC-F006-1). A request that carries
 * a valid `cor_` id in `X-Correlation-Id` (the app's client sends one,
 * AC-F016-3) keeps it; any other request gets a new one. The id is echoed on
 * the response and set on the request logger.
 */
import { isId, newId, type Id } from "@ce/core/ids";
import { createLogger, type LogSink } from "@ce/core/logger";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types.ts";

export const CORRELATION_HEADER = "X-Correlation-Id";

export interface CorrelationOptions {
  /** Where log lines go; the default is the console (Workers Logs). */
  sink?: LogSink;
}

export function correlationMiddleware(options: CorrelationOptions = {}): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const incoming = c.req.header(CORRELATION_HEADER);
    const correlationId: Id<"cor"> = isId(incoming, "cor") ? incoming : newId("cor");
    c.set("correlationId", correlationId);
    c.set(
      "logger",
      createLogger({
        correlationId,
        fields: { method: c.req.method, path: c.req.path },
        ...(options.sink ? { sink: options.sink } : {}),
      }),
    );
    await next();
    c.res.headers.set(CORRELATION_HEADER, correlationId);
  };
}
