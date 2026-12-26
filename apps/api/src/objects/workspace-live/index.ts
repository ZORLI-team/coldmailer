/**
 * WorkspaceLive (AC-F028-4): one Durable Object per workspace that holds the
 * open inboxes' WebSockets (hibernating between messages) and tells each one
 * about the threads it may see. The API Worker hands over each socket with
 * the viewer's visible mailboxes, worked out by the same ownership rules as
 * the thread list; a change is sent only to sockets whose list holds the
 * thread's mailbox. A socket's list is good for VISIBLE_MAILBOX_CACHE_SECONDS:
 * after that it is closed with LIVE_RENEW_CLOSE_CODE at the next change, and
 * the app connects again with a new ticket, so a lost share or role takes
 * effect. Messages carry ids only, never a subject or a body.
 */
import { LIVE_RENEW_CLOSE_CODE } from "@ce/core/constants";
import { parseWith } from "@ce/core/validation";
import { DurableObject } from "cloudflare:workers";
import {
  LIVE_VIEWER_HEADER,
  liveChangeSchema,
  liveViewerSchema,
  type LiveChange,
  type LiveViewer,
} from "./client.ts";

const UPGRADE_REQUIRED = 426;
const SWITCHING_PROTOCOLS = 101;

export class WorkspaceLive extends DurableObject {
  /** Accepts a socket the API Worker forwarded, with its viewer. */
  override fetch(request: Request): Response {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response(null, { status: UPGRADE_REQUIRED });
    const viewer = parseWith(
      liveViewerSchema,
      JSON.parse(request.headers.get(LIVE_VIEWER_HEADER) ?? "null"),
      {
        source: "live viewer",
      },
    );
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(viewer);
    return new Response(null, { status: SWITCHING_PROTOCOLS, webSocket: client });
  }

  /** Tells every socket that may see the thread's mailbox; answers how many were told. */
  notify(input: LiveChange): number {
    const change = parseWith(liveChangeSchema, input, { source: "live change" });
    const now = Date.now();
    let told = 0;
    for (const socket of this.ctx.getWebSockets()) {
      const viewer = socket.deserializeAttachment() as LiveViewer | null;
      // A socket told to renew is listed until its close completes, and refuses a send (CR-221).
      if (viewer === null || socket.readyState !== WebSocket.OPEN) continue;
      try {
        if (viewer.mailboxIds.includes(change.mailboxId)) {
          socket.send(JSON.stringify({ type: "thread.changed", ...change }));
          told += 1;
        }
        // A socket due to renew still gets this change first, so the renewal loses nothing
        // (CR-123, PERF-14); the app then opens a new one with a fresh ticket.
        if (viewer.until <= now) socket.close(LIVE_RENEW_CLOSE_CODE, "renew");
      } catch {
        // It closed in between: the app connects again and reads what it missed; the rest are told.
      }
    }
    return told;
  }

  /** How many sockets are open, for health and tests. */
  connections(): number {
    return this.ctx.getWebSockets().length;
  }

  /** The app's keep-alive. */
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    if (message === "ping") socket.send("pong");
  }
}
