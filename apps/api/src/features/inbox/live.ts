/**
 * Tickets for live updates (AC-F028-4). A browser cannot send the session's
 * workspace header on a WebSocket, so the app first asks for a one-time
 * ticket (an ordinary signed-in request, checked like any other), then opens
 * `/v1/live?ticket=` with it. The ticket holds the workspace, the member and
 * the mailboxes they may read, and lives in KV for
 * VISIBLE_MAILBOX_CACHE_SECONDS, as long as that list may be trusted; the
 * WorkspaceLive object asks the app to renew after the same time.
 */
import { VISIBLE_MAILBOX_CACHE_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import { z } from "zod";
import type { LiveViewer } from "../../objects/workspace-live/client.ts";
import { INBOX_ERRORS } from "./errors.ts";

const TICKET_BYTES = 24;
const TICKET_PREFIX = "inbox:live-ticket:";

export const ticketSchema = z.string().regex(/^[0-9a-f]{48}$/);

const storedTicketSchema = z.strictObject({
  workspaceId: idSchema("ws"),
  userId: z.string().min(1),
  mailboxIds: z.array(z.string()),
  until: z.number().int(),
});

export type TicketStore = Pick<KVNamespace, "get" | "put" | "delete">;

export interface LiveTicket {
  readonly ticket: string;
  readonly expiresAt: number;
}

export async function issueTicket(
  store: TicketStore,
  holder: { workspaceId: Id<"ws">; userId: string; mailboxIds: readonly string[] },
  now: number,
): Promise<LiveTicket> {
  const ticket = [...crypto.getRandomValues(new Uint8Array(TICKET_BYTES))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const expiresAt = now + VISIBLE_MAILBOX_CACHE_SECONDS * MS_PER_SECOND;
  await store.put(
    `${TICKET_PREFIX}${ticket}`,
    JSON.stringify({ ...holder, mailboxIds: [...holder.mailboxIds], until: expiresAt }),
    { expirationTtl: VISIBLE_MAILBOX_CACHE_SECONDS },
  );
  return { ticket, expiresAt };
}

/** Takes the ticket (once) and answers who it was for; 401 when unknown or expired. */
export async function redeemTicket(
  store: TicketStore,
  ticket: string,
  now: number,
): Promise<{ workspaceId: Id<"ws">; viewer: LiveViewer }> {
  const key = `${TICKET_PREFIX}${ticket}`;
  const stored = await store.get(key, "json");
  if (stored === null) throw new AppError(INBOX_ERRORS.ticketInvalid);
  await store.delete(key);
  const parsed = parseWith(storedTicketSchema, stored, { source: "live ticket" });
  if (parsed.until <= now) throw new AppError(INBOX_ERRORS.ticketInvalid);
  return {
    workspaceId: parsed.workspaceId,
    viewer: { userId: parsed.userId, mailboxIds: parsed.mailboxIds, until: parsed.until },
  };
}
