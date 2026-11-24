/**
 * The archive and restore handlers' work for one request (CR-123, FLOW-9),
 * loaded when a request comes: the routes are mounted by features the event
 * runtime itself imports, so they import nothing that reaches it.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../events/runtime.ts";
import type { AppEnv } from "../../http/types.ts";
import { signedInUser } from "../../platform/ownership/http/viewer.ts";
import { setArchived, type ArchiveState } from "./archive.ts";
import type { ArchivableKind } from "./kinds.ts";

export async function archiveFor(
  c: Context<AppEnv>,
  kind: ArchivableKind,
  id: string,
  archive: boolean,
): Promise<ArchiveState> {
  const member = await signedInUser(c);
  const context = {
    runtime: createEventRuntime(c.env),
    logger: c.get("logger"),
    correlationId: c.get("correlationId"),
    member,
  };
  return await setArchived(context, kind, id, archive);
}
