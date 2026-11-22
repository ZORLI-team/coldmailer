/** The tracking controls' operations for one request: the database and who is changing them. */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import type { AppEnv } from "../../../http/types.ts";

export interface ControlsRequest {
  readonly db: Database;
  readonly workspaceId: Id<"ws">;
  readonly actor: string;
  readonly correlationId: string;
}

export async function controlsRequestOf(c: Context<AppEnv>): Promise<ControlsRequest> {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return {
    db: createEventRuntime(c.env).db,
    workspaceId,
    actor: userId,
    correlationId: c.get("correlationId"),
  };
}
