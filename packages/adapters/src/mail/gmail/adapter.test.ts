// T-025: the Gmail adapter's own behaviour beyond the contract suite, against
// the fake Gmail: in-thread replies (AC-F019-1), reading from the stored
// history position (AC-F019-2), the resync after an expired position
// (AC-F019-3), the watch for push mode, and Google's failures.
import { AppError } from "@ce/core/errors";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { inboundMessage, outgoingMail, readMessage } from "../contract/test/index.ts";
import { adapterRegistry } from "../../registry.ts";
import { cursorOf, parseCursor } from "./history.ts";
import type { MailboxAdapterContext } from "../contract/types.ts";
import { gmailWorld, SAM, START } from "./fixtures/gmail-world.ts";

const READ = { limit: 50 };
const WATCH_DAYS = 7;

async function codeOf(call: () => Promise<unknown>): Promise<string | null> {
  try {
    await call();
  } catch (error) {
    return error instanceof AppError ? error.code : "not-an-app-error";
  }
  return null;
}

/** The Gmail adapter from the API's registry, over a stand-in for Google. */
function built(overrides: Partial<MailboxAdapterContext> = {}) {
  return adapterRegistry.create("mailbox", "gmail", {
    mailbox: { id: "mbx_fake", address: SAM },
    config: { pushTopic: null },
    credentials: { kind: "oauth", accessToken: () => Promise.resolve("fake-token") },
    fetch: () => Promise.reject(new Error("not called")),
    connect: () => {
      throw new Error("Gmail never opens a TCP socket");
    },
    now: () => START,
    ...overrides,
  });
}

async function changes(world: ReturnType<typeof gmailWorld>, cursor: string, limit = READ.limit) {
  const batch = await world.adapter.readChanges(cursor, { limit });
  if (batch.kind !== "changes") throw new Error("expired");
  return batch;
}

describe("the Gmail adapter", () => {
  it("AC-F019-1 sends a reply with the Gmail thread id plus In-Reply-To and References", async () => {
    const world = gmailWorld();
    const first = await world.adapter.send(outgoingMail(SAM));
    const theirs = inboundMessage({
      to: SAM,
      subject: "Re: A question about your onboarding",
      inReplyTo: first.messageId,
      references: [first.messageId],
    });
    await world.deliver(theirs.raw);
    const reply = outgoingMail(SAM, {
      subject: "Re: A question about your onboarding",
      inReplyTo: theirs.messageId,
      references: [first.messageId, theirs.messageId],
      providerThreadId: first.providerThreadId,
    });
    const receipt = await world.adapter.send(reply);
    expect(receipt.providerThreadId).toBe(first.providerThreadId);
    const stored = world.gmail.findByMessageId(SAM, reply.messageId);
    expect(stored?.threadId).toBe(first.providerThreadId);
    expect([...(stored?.labelIds ?? [])]).toEqual(["SENT"]);
    const sent = await readMessage(world.gmail.submitted(SAM).at(-1) ?? "");
    expect(sent.inReplyTo).toBe(theirs.messageId);
    expect(sent.references).toEqual([first.messageId, theirs.messageId]);
    expect(receipt.sentAt).toBe(new Date(world.clock.now()).toISOString());
  });

  it("AC-F019-1 a first email names no thread, so Gmail starts a new one", async () => {
    const world = gmailWorld();
    const one = await world.adapter.send(outgoingMail(SAM));
    const two = await world.adapter.send(outgoingMail(SAM));
    expect(one.providerThreadId).not.toBe(two.providerThreadId);
  });

  it("CR-220 a reply whose conversation was deleted in Gmail goes on its own", async () => {
    const world = gmailWorld();
    const sent = await world.adapter.send(
      outgoingMail(SAM, { providerThreadId: "deadbeefdeadbeef" }),
    );
    expect(sent.providerThreadId).not.toBe("deadbeefdeadbeef");
    expect(sent.providerThreadId).not.toBeNull();
  });

  it("AC-F019-2 reads the history from the stored position, and only what came after it", async () => {
    const world = gmailWorld();
    const stored = await world.adapter.currentPosition();
    const first = inboundMessage({ to: SAM, subject: "First" });
    await world.deliver(first.raw);
    const batch = await changes(world, stored);
    const asked = world.gmail.requests.filter((request) => request.url.includes("/history"));
    expect(new URL(asked.at(-1)?.url ?? "").searchParams.get("startHistoryId")).toBe(stored);
    expect(batch.messages).toHaveLength(1);
    expect(batch.messages[0]?.folder).toBe("inbox");
    expect(batch.messages[0]?.providerThreadId).toBeTruthy();
    const second = inboundMessage({ to: SAM, subject: "Second" });
    await world.deliver(second.raw);
    const next = await changes(world, batch.cursor);
    expect((await readMessage(next.messages[0]?.raw ?? "")).messageId).toBe(second.messageId);
    expect(next.messages).toHaveLength(1);
  });

  it("AC-F019-2 continues a page from its cursor, and keeps a part-read history record", () => {
    expect(parseCursor("123")).toEqual({ historyId: "123", skip: 0 });
    expect(parseCursor(cursorOf({ historyId: "123", skip: 2 }))).toEqual({
      historyId: "123",
      skip: 2,
    });
    expect(parseCursor("not-a-cursor")).toBeNull();
  });

  it("AC-F019-3 a cursor this adapter did not issue is treated as expired", async () => {
    const world = gmailWorld();
    expect(await world.adapter.readChanges("delta:abc", READ)).toEqual({ kind: "expired" });
  });

  it("AC-F019-3 an expired position re-reads the threads by Message-ID, then answers a fresh position", async () => {
    const world = gmailWorld();
    const cursor = await world.adapter.currentPosition();
    const ours = await world.adapter.send(outgoingMail(SAM));
    const reply = inboundMessage({
      to: SAM,
      subject: "Re: A question about your onboarding",
      inReplyTo: ours.messageId,
      references: [ours.messageId],
    });
    await world.deliver(reply.raw);
    await world.deliver(inboundMessage({ to: SAM, subject: "Personal" }).raw);
    await world.expireCursors();
    expect(await world.adapter.readChanges(cursor, READ)).toEqual({ kind: "expired" });

    const gone = { providerThreadId: "no-such-thread", messageIds: [ours.messageId] };
    const result = await world.adapter.resync([
      gone,
      { providerThreadId: null, messageIds: [reply.messageId] },
    ]);
    const folders = result.messages.map((message) => message.folder);
    expect(folders).toEqual(["sent", "inbox"]);
    expect(result.messages.every((m) => m.providerThreadId === ours.providerThreadId)).toBe(true);
    expect(await changes(world, result.cursor)).toMatchObject({ messages: [], more: false });
  });

  it("AC-F019-2 push mode starts and stops the mailbox's watch on the app's topic", async () => {
    const world = gmailWorld({ pushTopic: "projects/acme-mail/topics/gmail-push" });
    const watch = await world.adapter.watch();
    expect(watch.expiresAt).toBe(world.clock.now() + WATCH_DAYS * MS_PER_DAY);
    expect(watch.historyId).toBe(await world.adapter.currentPosition());
    await world.adapter.stopWatch();
    expect(await codeOf(() => gmailWorld().adapter.watch())).toBe("mail.rejected");
  });

  it("T-025 maps Google's failures onto the mail errors, naming no token", async () => {
    const world = gmailWorld();
    world.gmail.failNext(403);
    expect(await codeOf(() => world.adapter.verify())).toBe("mail.unauthorized");
    world.gmail.failNext(500);
    expect(await codeOf(() => world.adapter.currentPosition())).toBe("mail.unavailable");
    const offline = built({ fetch: () => Promise.reject(new TypeError("network down")) });
    expect(await codeOf(() => offline.verify())).toBe("mail.unavailable");
    const garbled = built({ fetch: () => Promise.resolve(new Response("<html>")) });
    expect(await codeOf(() => garbled.currentPosition())).toBe("mail.bad_response");
    const password = built({
      credentials: {
        kind: "password",
        username: SAM,
        password: "fake-password",
        smtp: { host: "smtp.example", port: 465, security: "tls" },
        imap: { host: "imap.example", port: 993, security: "tls" },
      },
    });
    expect(await codeOf(() => password.verify())).toBe("mail.unauthorized");
  });

  it("CR-168 reads a 403 that names a usage limit as a rate limit, not as a refused sign-in", async () => {
    const world = gmailWorld();
    for (const reason of ["userRateLimitExceeded", "rateLimitExceeded", "dailyLimitExceeded"]) {
      world.gmail.failNext(403, 1, reason);
      expect(await codeOf(() => world.adapter.send(outgoingMail(SAM)))).toBe("mail.rate_limited");
    }
    for (const reason of ["domainPolicy", "insufficientPermissions"]) {
      world.gmail.failNext(403, 1, reason);
      expect(await codeOf(() => world.adapter.verify())).toBe("mail.unauthorized");
    }
    const answering = (body: string) =>
      built({ fetch: () => Promise.resolve(new Response(body, { status: 403 })) });
    const newer = { error: { code: 403, details: [{ reason: "RATE_LIMIT_EXCEEDED" }] } };
    expect(await codeOf(() => answering(JSON.stringify(newer)).verify())).toBe("mail.rate_limited");
    expect(await codeOf(() => answering("<html>").verify())).toBe("mail.unauthorized");
  });

  it("T-025 is installed in the API's adapter registry as the Google mailbox adapter", () => {
    expect(adapterRegistry.find("gmail")).toMatchObject({
      kind: "mailbox",
      provider: "google",
      allowedFor: ["cold", "replies", "notices"],
    });
    expect(() => built({ config: { pushTopic: "not-a-topic" } })).toThrow(AppError);
  });
});
