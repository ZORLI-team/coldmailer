// CR-158: connecting and removing Cal.com and Calendly through the API: who
// may, where the secrets are kept, and what is asked of Calendly. A fake
// Calendly answers; fake values only.
import { BOOKING_CONNECTIONS_MAX } from "@ce/core/constants";
import { newId, type Id } from "@ce/core/ids";
import { auditLog, bookingConnections, vaultEntries } from "@ce/db";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../http/fixtures/http.ts";
import { db, provisionedWorkspace } from "../sequences/fixtures/sequences.ts";
import {
  booking,
  calcomConnected,
  calcomDelivers,
  calendly,
  calendlySignature,
  call,
  member,
  send,
  TOKEN,
  useBookings,
  type ConnectionJson,
} from "./fixtures/bookings.ts";

useBookings();

const PATH = "/v1/booking-connections";

async function setUp() {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, as: member(workspaceId) };
}

async function secretsOf(workspaceId: Id<"ws">) {
  const rows = await db().forWorkspace(workspaceId).select(vaultEntries);
  return rows.filter((row) => row.name.startsWith("bookings."));
}

const connectCalendly = (as: ReturnType<typeof member>) =>
  send("POST", PATH, as, { provider: "calendly", token: TOKEN });

describe("booking connections", () => {
  it("CR-158 Cal.com gets its own address and a secret that is answered once and kept in the vault", async () => {
    const { workspaceId, as } = await setUp();
    const { connection, secret } = await calcomConnected(as);
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(connection).toMatchObject({
      provider: "calcom",
      label: "Dana's Cal.com",
      lastReceivedAt: null,
    });
    expect(connection.url).toMatch(
      new RegExp(`/v1/webhooks/bookings/${workspaceId}/${connection.id}$`),
    );
    const list = await (await call(PATH, as)).text();
    expect(list).not.toContain(secret);
    expect(JSON.parse(list)).toMatchObject({
      items: [{ id: connection.id }],
      max: BOOKING_CONNECTIONS_MAX,
    });
    expect(await secretsOf(workspaceId)).toHaveLength(1);
    const audit = await db().forWorkspace(workspaceId).select(auditLog);
    expect(audit.map((row) => row.action)).toContain("booking_connection.added");
    expect(JSON.stringify(audit)).not.toContain(secret);
    expect(calendly.asked).toEqual([]);
  });

  it("CR-158 changing connections needs settings.update, adding one a recent sign-in, listing settings.read", async () => {
    const { as } = await setUp();
    const body = { provider: "calcom", label: "Dana" };
    expect((await send("POST", PATH, { ...as, deny: "settings.update" }, body)).status).toBe(403);
    expect((await send("POST", PATH, { ...as, stale: true }, body)).status).toBe(403);
    expect((await call(PATH, { ...as, deny: "settings.read" })).status).toBe(403);
    const { connection } = await calcomConnected(as);
    const remove = `${PATH}/${connection.id}`;
    expect((await send("DELETE", remove, { ...as, deny: "settings.update" })).status).toBe(403);
    // Another workspace has no such connection.
    const other = await setUp();
    expect((await send("DELETE", remove, other.as)).status).toBe(404);
  });

  it("CR-158 Calendly is subscribed with the token, takes signed deliveries, and is unsubscribed on removal", async () => {
    const { workspaceId, as } = await setUp();
    const response = await connectCalendly(as);
    expect(response.status, await response.clone().text()).toBe(201);
    const { connection, secret } = await response.json<{
      connection: ConnectionJson;
      secret: null;
    }>();
    expect(secret).toBeNull();
    expect(connection.label).toBe("Dana Okafor");
    const subscribed = calendly.asked.find((each) => each.method === "POST");
    expect(subscribed?.body).toMatchObject({ url: connection.url, scope: "user" });
    const again = await connectCalendly(as);
    expect(await errorOf(again)).toMatchObject({ code: "booking.already_connected" });

    const body = JSON.stringify({ event: "routing_form_submission.created", payload: {} });
    const { pathname } = new URL(connection.url);
    const key = String(subscribed?.body?.["signing_key"]);
    const deliver = (signature: string) =>
      call(pathname, null, {
        method: "POST",
        body,
        headers: { "Calendly-Webhook-Signature": signature },
      });
    expect((await deliver(await calendlySignature("another key", body))).status).toBe(401);
    expect((await deliver(await calendlySignature(key, body))).status).toBe(200);

    expect((await send("DELETE", `${PATH}/${connection.id}`, as)).status).toBe(200);
    expect(calendly.asked.at(-1)).toMatchObject({
      method: "DELETE",
      url: "https://api.calendly.com/webhook_subscriptions/SUB1",
    });
    expect(await secretsOf(workspaceId)).toEqual([]);
    expect((await deliver(await calendlySignature(key, body))).status).toBe(404);
  });

  it("CR-158 a token Calendly refuses connects nothing and leaves no secret behind", async () => {
    const { workspaceId, as } = await setUp();
    for (const [status, code] of [
      [401, "booking.token_refused"],
      [403, "booking.token_scopes"],
      [500, "booking.calendly_unavailable"],
    ] as const) {
      calendly.refuse(status);
      const response = await connectCalendly(as);
      const text = await response.clone().text();
      expect(await errorOf(response)).toMatchObject({ code });
      expect(text).not.toContain(TOKEN);
    }
    expect(await secretsOf(workspaceId)).toEqual([]);
    expect(await db().forWorkspace(workspaceId).select(bookingConnections)).toEqual([]);
  });

  it("CR-158 a workspace holds at most BOOKING_CONNECTIONS_MAX connections", async () => {
    const { workspaceId, as } = await setUp();
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    await database.batch(
      Array.from({ length: BOOKING_CONNECTIONS_MAX }, () =>
        workspace.insert(bookingConnections, {
          id: newId("bkc"),
          provider: "calcom",
          label: "Someone",
          createdBy: "usr_owner",
        }),
      ),
    );
    const response = await send("POST", PATH, as, { provider: "calcom", label: "One more" });
    expect(await errorOf(response)).toMatchObject({ code: "booking.limit_reached" });
  });

  it("CR-158 a delivery is refused unless it is signed with that connection's secret, before it is read", async () => {
    const { workspaceId, as } = await setUp();
    const first = await calcomConnected(as);
    const second = await calcomConnected(as, "Lee's Cal.com");
    const crossed = { path: first.path, secret: second.secret };
    const refused = await calcomDelivers(crossed, "BOOKING_CREATED", booking("b1", "a@b.example"));
    expect(refused.status).toBe(401);
    expect((await call(first.path, null, { method: "POST", body: "not json" })).status).toBe(401);
    const unknown = `/v1/webhooks/bookings/${workspaceId}/${newId("bkc")}`;
    expect((await call(unknown, null, { method: "POST", body: "{}" })).status).toBe(404);
    // Cal.com's own test ping is a signed delivery: the connection is seen working.
    expect((await calcomDelivers(first, "PING")).status).toBe(200);
    const list = await (await call(PATH, as)).json<{ items: ConnectionJson[] }>();
    const seen = new Map(list.items.map((each) => [each.id, each.lastReceivedAt]));
    expect(seen.get(first.connection.id)).toEqual(expect.any(Number));
    expect(seen.get(second.connection.id)).toBeNull();
  });
});
