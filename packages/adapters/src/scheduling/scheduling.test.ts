// CR-158: the scheduling adapters check each delivery's signature over the raw
// body, read bookings, moves and cancellations, and make and end Calendly's
// subscription. Nothing real is called.
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import {
  CALENDLY_API,
  calendlyAccount,
  schedulingAdapters,
  subscribeCalendly,
  unsubscribeCalendly,
  type CalendlyFetch,
} from "./index.ts";

const { calcom, calendly } = schedulingAdapters;
const SECRET = "test-signing-secret";
const NOW = Date.UTC(2027, 0, 5, 9);
async function hmac(text: string, secret = SECRET): Promise<string> {
  const encoder = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), algorithm, false, [
    "sign",
  ]);
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
  return [...signed].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("Cal.com deliveries", () => {
  const body = JSON.stringify({
    triggerEvent: "BOOKING_CREATED",
    createdAt: "2027-01-05T09:00:00Z",
    payload: {
      uid: "abc",
      title: "Intro",
      startTime: "2027-01-07T10:00:00Z",
      organizer: { email: "me@us.example" },
      attendees: [{ email: " Dana@Acme.example " }, { email: "lee@acme.example" }, { email: "" }],
    },
  });
  const check = (signature: string | null, text = body) =>
    calcom.verify({
      body: text,
      headers: new Headers(signature === null ? {} : { "X-Cal-Signature-256": signature }),
      secret: SECRET,
      now: NOW,
    });

  it("CR-158 accepts only the raw body signed with the connection's secret", async () => {
    expect(await check(await hmac(body))).toBe("valid");
    expect(await check(await hmac(body), `${body} `)).toBe("invalid");
    expect(await check(await hmac(body, "other"))).toBe("invalid");
    expect(await check("zz")).toBe("invalid");
    expect(await check(null)).toBe("unsigned");
    expect(await check("no-secret-provided")).toBe("unsigned");
  });

  it("CR-158 reads bookings, moves and cancellations, and ignores the rest", () => {
    expect(calcom.read(body)).toEqual({
      kind: "booked",
      externalId: "abc",
      replaces: null,
      startsAt: Date.UTC(2027, 0, 7, 10),
      attendees: ["dana@acme.example", "lee@acme.example"],
    });
    const event = (triggerEvent: string, payload: unknown) =>
      calcom.read(JSON.stringify({ triggerEvent, payload }));
    expect(
      event("BOOKING_RESCHEDULED", {
        uid: "def",
        rescheduleUid: "abc",
        startTime: "soon",
        attendees: [],
      }),
    ).toMatchObject({ externalId: "def", replaces: "abc", startsAt: null });
    expect(event("BOOKING_CANCELLED", { uid: "abc" })).toEqual({
      kind: "cancelled",
      externalId: "abc",
    });
    expect(event("PING", {})).toEqual({ kind: "ignored" });
    expect(event("BOOKING_REQUESTED", { uid: "abc" })).toEqual({ kind: "ignored" });
  });

  it("CR-158 says so when a custom template changed the format", () => {
    const unreadable = expect.objectContaining({ code: "booking.unreadable" }) as Error;
    expect(() => calcom.read("uid=abc")).toThrow(unreadable);
    expect(() => calcom.read('{"uid":"abc"}')).toThrow(unreadable);
    expect(() => calcom.read('{"triggerEvent":"BOOKING_CREATED","payload":{}}')).toThrow(
      unreadable,
    );
  });
});

describe("Calendly deliveries", () => {
  const invitee = `${CALENDLY_API}/scheduled_events/E1/invitees/I1`;
  const body = JSON.stringify({
    event: "invitee.created",
    payload: {
      uri: invitee,
      email: "Dana@Acme.example",
      rescheduled: false,
      old_invitee: null,
      scheduled_event: { start_time: "2027-01-07T10:00:00.000000Z" },
    },
  });
  const seconds = NOW / 1000;
  const check = (header: string | null) =>
    calendly.verify({
      body,
      headers: new Headers(header === null ? {} : { "Calendly-Webhook-Signature": header }),
      secret: SECRET,
      now: NOW,
    });
  const signed = async (at: number) => `t=${String(at)},v1=${await hmac(`${String(at)}.${body}`)}`;

  it("CR-158 CL-SEC-03 accepts a fresh signature and refuses old, forged or missing ones", async () => {
    expect(await check(await signed(seconds))).toBe("valid");
    expect(await check(await signed(seconds - WEBHOOK_REPLAY_WINDOW_SECONDS - 1))).toBe("expired");
    expect(await check(`t=${String(seconds)},v1=${await hmac(body)}`)).toBe("invalid");
    expect(await check("v1=abc")).toBe("invalid");
    expect(await check(null)).toBe("unsigned");
  });

  it("CR-158 a move is one booking with a new id, not a cancellation", () => {
    expect(calendly.read(body)).toEqual({
      kind: "booked",
      externalId: invitee,
      replaces: null,
      startsAt: Date.UTC(2027, 0, 7, 10),
      attendees: ["dana@acme.example"],
    });
    const event = (name: string, payload: object) =>
      calendly.read(JSON.stringify({ event: name, payload: { uri: invitee, ...payload } }));
    expect(event("invitee.canceled", { rescheduled: true })).toEqual({ kind: "ignored" });
    expect(event("invitee.canceled", { rescheduled: false })).toEqual({
      kind: "cancelled",
      externalId: invitee,
    });
    expect(event("invitee.created", { email: "a@b.example", old_invitee: "old" })).toMatchObject({
      replaces: "old",
      startsAt: null,
    });
    expect(event("routing_form_submission.created", {})).toEqual({ kind: "ignored" });
    expect(() => calendly.read('{"event":"invitee.created","payload":null}')).toThrow(
      expect.objectContaining({ code: "booking.unreadable" }),
    );
  });
});

describe("the Calendly subscription", () => {
  const account = { uri: `${CALENDLY_API}/users/U1`, name: "Sam", organization: "org" };
  const answering =
    (status: number, body: unknown = null, seen: [string, RequestInit][] = []): CalendlyFetch =>
    (url, init) => {
      seen.push([url, init]);
      return Promise.resolve(new Response(body === null ? null : JSON.stringify(body), { status }));
    };
  const code = (value: string) => expect.objectContaining({ code: value }) as Error;

  it("CR-158 reads whose token it is, subscribes to that person's bookings and ends it", async () => {
    const seen: [string, RequestInit][] = [];
    const me = {
      resource: {
        uri: account.uri,
        name: "Sam",
        current_organization: "org",
        email: "x@y.example",
      },
    };
    expect(await calendlyAccount(answering(200, me, seen), "tok")).toEqual(account);
    const uri = `${CALENDLY_API}/webhook_subscriptions/W1`;
    const subscription = { account, callbackUrl: "https://api.us.example/hook", signingKey: "key" };
    expect(
      await subscribeCalendly(answering(201, { resource: { uri } }, seen), "tok", subscription),
    ).toBe(uri);
    await unsubscribeCalendly(answering(204, null, seen), "tok", uri);
    await unsubscribeCalendly(answering(404, null, seen), "tok", uri);
    await unsubscribeCalendly(answering(500, null, seen), "tok", "https://elsewhere.example/x");
    expect(seen.map(([url, init]) => `${init.method ?? ""} ${url}`)).toEqual([
      `GET ${CALENDLY_API}/users/me`,
      `POST ${CALENDLY_API}/webhook_subscriptions`,
      `DELETE ${uri}`,
      `DELETE ${uri}`,
    ]);
    expect(JSON.parse(seen[1]?.[1].body as string)).toEqual({
      url: subscription.callbackUrl,
      events: ["invitee.created", "invitee.canceled"],
      organization: "org",
      user: account.uri,
      scope: "user",
      signing_key: "key",
    });
  });

  it("CR-158 says what is wrong with a token, and never repeats it", async () => {
    const cases: [number, string][] = [
      [401, "booking.token_refused"],
      [403, "booking.token_scopes"],
      [400, "booking.subscribe_refused"],
      [429, "booking.calendly_unavailable"],
      [503, "booking.calendly_unavailable"],
      [200, "booking.calendly_unavailable"],
    ];
    for (const [status, expected] of cases)
      await expect(calendlyAccount(answering(status, {}), "tok-secret")).rejects.toThrow(
        code(expected),
      );
    await expect(
      calendlyAccount(() => Promise.reject(new Error("no route")), "tok-secret"),
    ).rejects.toThrow(code("booking.calendly_unavailable"));
    await expect(
      unsubscribeCalendly(answering(401), "tok", `${CALENDLY_API}/webhook_subscriptions/W1`),
    ).rejects.toThrow(code("booking.token_refused"));
  });
});
