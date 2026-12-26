/** The workspace an event belongs to; refuses one without (CR-228). */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";

export function eventWorkspace(event: EventEnvelope): Id<"ws"> {
  return parseWith(idSchema("ws"), event.workspaceId, { source: "event workspace" });
}
