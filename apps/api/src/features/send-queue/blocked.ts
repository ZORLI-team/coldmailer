/**
 * Whether a mailbox sends no cold email now, whatever its queue says
 * (CR-202): signed out, on a domain that fails its checks, or the like. The
 * send asks the same two checks (`send/checks.ts`), so an email gets no time
 * here that the send would refuse.
 */
import { isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import { domainSettings, sendingAllowed } from "../domains/index.ts";
import { usableMailbox } from "../mailboxes/index.ts";

export async function mailboxBlocked(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  mailboxId: Id<"mbx">,
): Promise<boolean> {
  try {
    const { address } = await usableMailbox(runtime.db, workspaceId, mailboxId);
    const mainDomain = await domainSettings(runtime, logger).mainDomain(workspaceId);
    const purpose = "cold";
    await sendingAllowed(runtime.db, { workspaceId, mailboxId, address, purpose, mainDomain });
    return false;
  } catch (error) {
    if (isAppError(error)) return true;
    throw error;
  }
}
