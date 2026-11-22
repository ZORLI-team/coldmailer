/**
 * What the Graph webhooks and the subscription keeper reach outside the
 * Worker: Graph over `fetch` (through the Microsoft 365 adapter), the
 * clock, and a mailbox's access token (its coordinator's). Tests swap in the
 * fake Graph's fetch, a fake clock and the fake's tokens.
 */
import type { Id } from "@ce/core/ids";

export interface MailboxRef {
  readonly workspaceId: Id<"ws">;
  readonly mailboxId: Id<"mbx">;
}

export interface GraphWebhookOverrides {
  readonly fetch: typeof fetch;
  now(): number;
  /** The mailbox's current access token from its coordinator; null to ask the coordinator. */
  readonly accessToken: ((mailbox: MailboxRef) => Promise<string | null>) | null;
}

const workers: GraphWebhookOverrides = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  accessToken: null,
};
let current: GraphWebhookOverrides = workers;

export function graphWebhookOverrides(): GraphWebhookOverrides {
  return current;
}

/** Replaces them; answers the previous ones. Tests only. */
export function setGraphWebhookOverrides(
  next: Partial<GraphWebhookOverrides>,
): GraphWebhookOverrides {
  const previous = current;
  current = { ...current, ...next };
  return previous;
}
