// T-056: the Microsoft 365 adapter's own behaviour beyond the shared suite:
// replies through Graph's reply action (AC-F044-1), delta reads in pages
// and from cursors it issued only, the subscription calls (AC-F044-2), the
// mapping of Graph's failures, and its place in the API's registry.
import { describe, expect, it } from "vitest";
import { adapterRegistry } from "../../registry.ts";
import { inboundMessage, outgoingMail } from "../contract/test/messages.ts";
import { createFakeGraph, FakeClock } from "@ce/testing";
import { createGraphAdapter } from "./adapter.ts";
import { SAM, START, graphWorld } from "./fixtures/graph-world.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";

const HOUR = 3_600_000;
const READ = { limit: 50 };

async function changes(world: ReturnType<typeof graphWorld>, cursor: string, limit = 50) {
  const batch = await world.adapter.readChanges(cursor, { limit });
  if (batch.kind !== "changes") throw new Error("expired");
  return batch;
}

describe("the Microsoft 365 adapter", () => {
  it("AC-F044-1 replies with Graph's reply action on the message answered, in its conversation", async () => {
    const world = graphWorld();
    const first = await world.adapter.send(outgoingMail(SAM));
    const theirs = inboundMessage({
      to: SAM,
      subject: "Re: A question about your onboarding",
      inReplyTo: first.messageId,
      references: [first.messageId],
    });
    const delivered = await world.graph.deliver(SAM, theirs.raw);
    const reply = outgoingMail(SAM, {
      subject: "Re: A question about your onboarding",
      inReplyTo: theirs.messageId,
      references: [first.messageId, theirs.messageId],
      providerThreadId: delivered.conversationId,
    });
    const receipt = await world.adapter.send(reply);
    const [sent, replied] = world.graph.submissions(SAM);
    expect(sent).toMatchObject({ via: "sendMail", replyTo: null });
    expect(replied).toMatchObject({ via: "reply", replyTo: delivered.id });
    expect(receipt.providerThreadId).toBe(first.providerThreadId);
    expect(receipt.providerMessageId).toBe(world.graph.findByMessageId(SAM, reply.messageId)?.id);
  });

  it("AC-F044-1 a reply to a message the mailbox no longer holds goes out with sendMail", async () => {
    const world = graphWorld();
    const reply = outgoingMail(SAM, { inReplyTo: "<gone@prospect.example>", references: [] });
    const receipt = await world.adapter.send(reply);
    expect(world.graph.submissions(SAM).map((entry) => entry.via)).toEqual(["sendMail"]);
    expect(receipt.providerThreadId).toEqual(expect.any(String));
  });

  it("AC-F044-4 reads only what arrived after its position, and keeps its place inside a page", async () => {
    const world = graphWorld();
    await world.graph.deliver(SAM, inboundMessage({ to: SAM, subject: "Before" }).raw);
    world.clock.advance(HOUR / 4);
    let cursor = await world.adapter.currentPosition();
    for (const subject of ["One", "Two", "Three"])
      await world.graph.deliver(SAM, inboundMessage({ to: SAM, subject }).raw);
    const first = await changes(world, cursor, 1);
    expect(first).toMatchObject({ more: true });
    expect(first.messages).toHaveLength(1);
    cursor = first.cursor;
    const rest = await changes(world, cursor);
    expect(rest.messages.map((message) => message.folder)).toEqual(["inbox", "inbox"]);
    expect(rest.more).toBe(false);
    expect((await changes(world, rest.cursor)).messages).toEqual([]);
  });

  it("AC-F044-4 a cursor it did not issue, or one pointing off Graph, is expired, so no token leaves", async () => {
    const world = graphWorld();
    const cursor = await world.adapter.currentPosition();
    const position = decodeCursor(cursor);
    expect(position).not.toBeNull();
    expect(await world.adapter.readChanges("12345", READ)).toEqual({ kind: "expired" });
    const forged = cursor.replace("g1.", "g1.x");
    expect(await world.adapter.readChanges(forged, READ)).toEqual({ kind: "expired" });
    const onGraph = { link: "https://graph.microsoft.com/v1.0/x", skip: 0 };
    expect(decodeCursor(encodeCursor({ inbox: onGraph, sent: onGraph }))).not.toBeNull();
    const before = world.graph.requests.length;
    const offGraph = { link: "https://evil.example/v1.0/x", skip: 0 };
    const evil = `g1.${btoa(JSON.stringify({ inbox: offGraph, sent: offGraph })).replace(/=+$/, "")}`;
    expect(decodeCursor(evil)).toBeNull();
    expect(await world.adapter.readChanges(evil, READ)).toEqual({ kind: "expired" });
    expect(world.graph.requests.length).toBe(before);
  });

  it("AC-F044-2 subscribes to the inbox, renews, reauthorizes and removes the subscription", async () => {
    const world = graphWorld();
    const expiresAt = world.clock.now() + 70 * HOUR;
    const made = await world.adapter.subscribe({
      notificationUrl: "https://api.example/v1/webhooks/graph/notifications",
      lifecycleNotificationUrl: "https://api.example/v1/webhooks/graph/lifecycle",
      clientState: "fake-client-state",
      expiresAt,
    });
    expect(made.expiresAt).toBe(expiresAt);
    const [stored] = world.graph.subscriptions(SAM);
    expect(stored).toMatchObject({
      id: made.id,
      resource: "me/mailFolders('inbox')/messages",
      changeType: "created",
      clientState: "fake-client-state",
    });
    world.graph.lifecycleNotification(made.id, "reauthorizationRequired");
    expect(await world.adapter.reauthorizeSubscription(made.id)).toBe(true);
    expect(world.graph.subscriptions(SAM)[0]?.reauthorizationRequired).toBe(false);
    const later = world.clock.now() + 60 * HOUR;
    const renewed = await world.adapter.renewSubscription(made.id, later);
    expect(renewed?.expiresAt).toBe(later);
    await world.adapter.removeSubscription(made.id);
    expect(await world.adapter.renewSubscription(made.id, expiresAt)).toBeNull();
    expect(await world.adapter.reauthorizeSubscription(made.id)).toBe(false);
  });

  it("CR-139 a sent message whose Sent Items copy cannot be looked up still counts as sent", async () => {
    const clock = new FakeClock(START);
    const graph = createFakeGraph({ clock });
    graph.addAccount({ address: SAM, name: "Sam Rivera" });
    const tokens = graph.grant(SAM);
    const adapter = createGraphAdapter({
      mailbox: { id: "mbx_fake", address: SAM },
      config: {},
      credentials: { kind: "oauth", accessToken: () => Promise.resolve(tokens.accessToken) },
      fetch: (input, init) =>
        String(input instanceof Request ? input.url : input).includes("sentitems")
          ? Promise.resolve(new Response("busy", { status: 503 }))
          : graph.fetch(input, init),
      connect: () => {
        throw new Error("Graph never opens a TCP socket");
      },
      now: () => clock.now(),
    });
    const receipt = await adapter.send(outgoingMail(SAM));
    expect(receipt.providerMessageId).toBeNull();
    expect(graph.submissions(SAM)).toHaveLength(1);
  });

  it("CR-139 a send whose answer is lost may have gone, so it is not retryable; a 503 or 429 is", async () => {
    const world = graphWorld();
    for (const [status, code] of [
      [500, "mail.outcome_unknown"],
      [503, "mail.unavailable"],
      [429, "mail.rate_limited"],
    ] as const) {
      world.graph.failNext(status);
      const error = await world.adapter.send(outgoingMail(SAM)).catch((caught: unknown) => caught);
      expect(error).toMatchObject({ code });
    }
  });

  it("T-056 maps Graph's failures onto the mail errors, naming no token", async () => {
    const world = graphWorld();
    for (const [status, code] of [
      [403, "mail.unauthorized"],
      [429, "mail.rate_limited"],
      [500, "mail.unavailable"],
    ] as const) {
      world.graph.failNext(status);
      const error = await world.adapter.verify().catch((caught: unknown) => caught);
      expect(error).toMatchObject({ code });
      expect(JSON.stringify(error)).not.toContain(world.secrets[0]);
    }
    const tooLong = world.adapter.subscribe({
      notificationUrl: "https://api.example/n",
      lifecycleNotificationUrl: "https://api.example/l",
      clientState: "x",
      expiresAt: world.clock.now() + 100 * HOUR,
    });
    await expect(tooLong).rejects.toMatchObject({ code: "mail.rejected" });
  });

  it("T-056 is installed in the API's adapter registry as the Microsoft mailbox adapter", () => {
    expect(adapterRegistry.find("graph")).toMatchObject({
      kind: "mailbox",
      provider: "microsoft",
      allowedFor: ["cold", "replies", "notices"],
    });
  });
});
