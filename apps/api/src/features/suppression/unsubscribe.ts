/**
 * What `/u/{token}` does (AC-F023-2). Showing the page (GET, and anything a
 * link scanner or prefetcher sends) only reads the token and never
 * suppresses. A POST with a valid token suppresses the address at once: a
 * one-click POST from the recipient's mail client (RFC 8058) or the page's
 * confirm button. A token that is not ours suppresses nothing.
 */
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../events/runtime.ts";
import { suppress, type SuppressOutcome } from "./suppress.ts";
import { readUnsubscribeToken } from "./token.ts";

export interface UnsubscribeContext {
  runtime: EventRuntime;
  logger: Logger;
  masterKey: string | undefined;
  correlationId: string;
}

export type UnsubscribeOutcome = SuppressOutcome | "invalid_token";

let clock: () => number = Date.now;

/** Replaces the unsubscribe routes' clock; answers the previous one. Tests only. */
export function setUnsubscribeClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

export function unsubscribeNow(): number {
  return clock();
}

/** Whether the token is one of ours, without changing anything. */
export async function isUnsubscribeToken(
  masterKey: string | undefined,
  token: string,
): Promise<boolean> {
  return (await readUnsubscribeToken(masterKey, token)) !== null;
}

/** Suppresses the token's address for the recipient who asked. */
export async function unsubscribe(
  context: UnsubscribeContext,
  token: string,
  source: "one_click" | "confirm_page",
): Promise<UnsubscribeOutcome> {
  const read = await readUnsubscribeToken(context.masterKey, token);
  if (read === null) {
    context.logger.warn("unsubscribe token refused", { source });
    return "invalid_token";
  }
  return suppress(context, {
    workspaceId: read.workspaceId,
    addressHash: read.addressHash,
    reason: "unsubscribed",
    contactId: null,
    unsubscribe: { source, messageId: read.messageId },
    actor: null,
    correlationId: context.correlationId,
  });
}
