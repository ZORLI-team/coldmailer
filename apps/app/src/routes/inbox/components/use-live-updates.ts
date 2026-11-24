/**
 * Live inbox updates (AC-F028-4): a one-time ticket from the API, then the
 * workspace's WebSocket, which names each thread the member may read that
 * changed. Close code 4001 asks for a new ticket at once; any other loss
 * reconnects after RETRY_DELAYS_SECONDS. A message that is not a thread
 * change is ignored. After a loss, the socket that opens again calls
 * `onReconnect`, since changes made while none was open were never sent
 * (CR-123, PERF-14); a planned renewal does not.
 */
import { useApiClient } from "@ce/client";
import { LIVE_REFRESH_COALESCE_MS, RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { useCallback, useEffect, useRef } from "react";
import { z } from "zod";

/** The live socket's close code that asks for a new ticket (T-034). */
export const RENEW_TICKET_CODE = 4001;
const MS_PER_SECOND = 1000;

const changeSchema = z.object({
  type: z.literal("thread.changed"),
  threadId: z.string(),
  mailboxId: z.string(),
});

export type ThreadChange = z.infer<typeof changeSchema>;

function readChange(data: unknown): ThreadChange | null {
  if (typeof data !== "string") return null;
  try {
    const parsed = changeSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function socketUrl(path: string, baseUrl: string): string {
  const url = new URL(path, baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

/**
 * Calls `onChange` for each change in the workspace the app acts in; a
 * workspace switch opens a new socket for the new one.
 */
export function useLiveUpdates(
  workspaceId: string | null,
  onChange: (change: ThreadChange) => void,
  onReconnect: () => void = () => undefined,
): void {
  const client = useApiClient();
  const latest = useRef(onChange);
  latest.current = onChange;
  const reconnected = useRef(onReconnect);
  reconnected.current = onReconnect;

  useEffect(() => {
    if (workspaceId === null || typeof WebSocket === "undefined") return undefined;
    let stopped = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    /** A socket was lost (not renewed), so the next one to open may have missed changes. */
    let lost = false;

    const retry = () => {
      if (stopped) return;
      const delays = RETRY_DELAYS_SECONDS;
      const seconds = delays[Math.min(failures, delays.length - 1)] ?? 0;
      failures += 1;
      timer = setTimeout(() => void connect(), seconds * MS_PER_SECOND);
    };

    const connect = async () => {
      let path: string;
      try {
        path = (await client.call("issueLiveTicket")).url;
      } catch {
        retry();
        return;
      }
      if (stopped) return;
      const opened = new WebSocket(socketUrl(path, client.baseUrl));
      socket = opened;
      opened.addEventListener("open", () => {
        failures = 0;
        if (lost) reconnected.current();
        lost = false;
      });
      opened.addEventListener("message", (event: MessageEvent) => {
        const change = readChange(event.data);
        if (change !== null) latest.current(change);
      });
      opened.addEventListener("close", (event: CloseEvent) => {
        if (stopped || socket !== opened) return;
        if (event.code === RENEW_TICKET_CODE) void connect();
        else {
          lost = true;
          retry();
        }
      });
    };

    void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [workspaceId, client]);
}

/**
 * `run` at most once per LIVE_REFRESH_COALESCE_MS: a burst of live changes
 * (a sync bringing in many messages) refreshes once, at its end (CR-123,
 * PERF-12).
 */
export function useCoalesced(run: () => void): () => void {
  const latest = useRef(run);
  latest.current = run;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  return useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      latest.current();
    }, LIVE_REFRESH_COALESCE_MS);
  }, []);
}
