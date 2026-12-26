/**
 * The bookings' Workers test harness, on the sequences' (provisioned
 * workspaces, fake mail servers and clock): a fake Calendly in place of the
 * bookings' `fetch`, and Cal.com deliveries signed as Cal.com signs them.
 * Fake values only; no scheduling tool is reached.
 */
import type { Id } from "@ce/core/ids";
import { meetings, outboxEvents } from "@ce/db";
import { afterAll, afterEach, beforeAll } from "vitest";
import { masterKey } from "../../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import {
  call as callWith,
  member,
  useMailboxesApi,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import { clock, db, eventOf, useSend } from "../../sequences/fixtures/sequences.ts";
import { setBookingOverrides, type BookingOverrides } from "../index.ts";

export { eventOf, member };

/** Calls the API with the MASTER_KEY the sequences' harness keeps mailbox passwords under. */
export function call(path: string, as: As | null, init: RequestInit = {}) {
  return callWith(path, as, init, masterKey);
}

export function send(method: string, path: string, as: As | null, body?: unknown) {
  return call(path, as, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const CALENDLY = "https://api.calendly.com";
export const TOKEN = "fake-calendly-token-for-tests";

interface Asked {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

function createFakeCalendly() {
  const asked: Asked[] = [];
  let refusal: number | null = null;
  return {
    asked,
    /** Every following call answers `status`. */
    refuse(status: number) {
      refusal = status;
    },
    reset() {
      asked.length = 0;
      refusal = null;
    },
    fetch: (url: string, init: RequestInit): Promise<Response> => {
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? init.body : null;
      asked.push({ method, url, body: body === null ? null : (JSON.parse(body) as Asked["body"]) });
      if (refusal !== null) return Promise.resolve(new Response("{}", { status: refusal }));
      if (method === "DELETE") return Promise.resolve(new Response(null, { status: 204 }));
      const resource =
        method === "GET"
          ? {
              uri: `${CALENDLY}/users/DANA`,
              name: "Dana Okafor",
              current_organization: `${CALENDLY}/organizations/ACME`,
            }
          : { uri: `${CALENDLY}/webhook_subscriptions/SUB1` };
      return Promise.resolve(Response.json({ resource }));
    },
  };
}
export const calendly = createFakeCalendly();

export function useBookings(): void {
  useMailboxesApi();
  useSend();
  let previous: BookingOverrides | null = null;
  beforeAll(() => {
    previous = setBookingOverrides({
      fetch: (url, init) => calendly.fetch(url, init),
      now: () => clock.now(),
    });
  });
  afterEach(() => {
    calendly.reset();
  });
  afterAll(() => {
    if (previous !== null) setBookingOverrides(previous);
  });
}

export interface ConnectionJson {
  id: string;
  provider: string;
  label: string;
  url: string;
  lastReceivedAt: number | null;
}

/** Connects Cal.com as an admin would; answers its delivery path and secret. */
export async function calcomConnected(as: As, label = "Dana's Cal.com") {
  const response = await send("POST", "/v1/booking-connections", as, { provider: "calcom", label });
  if (response.status !== 201) throw new Error(`not connected: ${String(response.status)}`);
  const { connection, secret } = await response.json<{
    connection: ConnectionJson;
    secret: string;
  }>();
  return { connection, secret, path: new URL(connection.url).pathname };
}

async function hmacHex(secret: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), algorithm, false, [
    "sign",
  ]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return [...signed].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Posts a delivery to `path` as Cal.com does, signed with `secret`. */
export async function calcomDelivers(
  to: { path: string; secret: string },
  triggerEvent: string,
  payload: Record<string, unknown> = {},
) {
  const body = JSON.stringify({ triggerEvent, createdAt: "2100-01-04T09:00:00Z", payload });
  const headers = { "X-Cal-Signature-256": await hmacHex(to.secret, body) };
  return await call(to.path, null, { method: "POST", body, headers });
}

/** A `BOOKING_CREATED` payload, starting two days from now. */
export function booking(uid: string, ...attendees: string[]) {
  return {
    uid,
    title: "Intro call",
    startTime: new Date(clock.now() + 2 * 86_400_000).toISOString(),
    attendees: attendees.map((email) => ({ email, name: "Someone" })),
  };
}

export async function calendlySignature(key: string, body: string, at = clock.now()) {
  const seconds = String(Math.floor(at / 1000));
  return `t=${seconds},v1=${await hmacHex(key, `${seconds}.${body}`)}`;
}

export async function meetingsIn(workspaceId: Id<"ws">) {
  // A row without an address only remembers that a booking ended before it was heard of.
  return (await db().forWorkspace(workspaceId).select(meetings)).filter(
    (row) => row.address !== "",
  );
}

export async function meetingEvents(workspaceId: Id<"ws">) {
  const rows = await db().forWorkspace(workspaceId).select(outboxEvents);
  return rows.filter((row) => row.type.startsWith("meeting."));
}
