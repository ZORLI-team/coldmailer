/** The Hono environment every API handler and middleware shares. */
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { RuntimeConfigResult, WorkerEnv } from "../config/index.ts";

export interface AppVariables {
  /** The request's `cor_` id (AC-F006-1), set by the correlation middleware. */
  correlationId: Id<"cor">;
  /** The request logger: every line carries the correlation id. */
  logger: Logger;
  /** The runtime config for this request, read once by the config middleware. */
  runtimeConfig: RuntimeConfigResult;
}

export interface AppEnv {
  Bindings: WorkerEnv;
  Variables: AppVariables;
}

export type Api = OpenAPIHono<AppEnv>;
