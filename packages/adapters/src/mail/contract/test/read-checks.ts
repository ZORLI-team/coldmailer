/**
 * Contract checks for reading: starting without history, reading changes in
 * order and in pages, an expired cursor and its resync, and the failures.
 */
import { expect } from "vitest";
import { changeBatchSchema, resyncResultSchema, syncCursorSchema } from "../types.ts";
import type { ChangeBatch, FetchedMail, MailboxAdapter, SyncCursor } from "../types.ts";
import type { ContractCheck } from "./check.ts";
import { expectMailError } from "./check.ts";
import { inboundMessage, messageIdsOf, outgoingMail } from "./messages.ts";

const READ = { limit: 50 };

async function read(adapter: MailboxAdapter, cursor: SyncCursor, limit = READ.limit) {
  return changeBatchSchema.parse(await adapter.readChanges(cursor, { limit }));
}

function changes(batch: ChangeBatch): Extract<ChangeBatch, { kind: "changes" }> {
  if (batch.kind !== "changes") throw new Error("The adapter answered an expired cursor.");
  return batch;
}

export const READ_CHECKS: readonly ContractCheck[] = [
  {
    id: "verify",
    title: "verify signs in with the mailbox's credentials and reads nothing",
    async run({ adapter }) {
      await expect(adapter.verify()).resolves.toBeUndefined();
    },
  },
  {
    id: "unauthorized",
    title: "refused credentials are mail.unauthorized, naming no token or password",
    async run(world) {
      world.failNext("unauthorized");
      await expectMailError(world, () => world.adapter.verify(), "mail.unauthorized");
    },
  },
  {
    id: "no-history",
    title: "reading starts at the connect moment: earlier mail is never read",
    async run({ adapter, address, deliver }) {
      await deliver(inboundMessage({ to: address, subject: "Before connecting" }).raw);
      const cursor = syncCursorSchema.parse(await adapter.currentPosition());
      const batch = changes(await read(adapter, cursor));
      expect(batch.messages).toEqual([]);
    },
  },
  {
    id: "changes",
    title: "reads new inbox mail oldest first, as raw bytes, once per cursor",
    async run({ adapter, address, deliver }) {
      const cursor = await adapter.currentPosition();
      const first = inboundMessage({ to: address, subject: "First" });
      const second = inboundMessage({ to: address, subject: "Second" });
      await deliver(first.raw);
      await deliver(second.raw);
      const batch = changes(await read(adapter, cursor));
      expect(await messageIdsOf(batch.messages)).toEqual([first.messageId, second.messageId]);
      expect(batch.messages.every((message) => message.folder === "inbox")).toBe(true);
      expect(batch.more).toBe(false);
      const again = changes(await read(adapter, batch.cursor));
      expect(again.messages).toEqual([]);
    },
  },
  {
    id: "paging",
    title: "answers at most the limit asked for and continues from its cursor",
    async run({ adapter, address, deliver }) {
      let cursor = await adapter.currentPosition();
      const sent = ["One", "Two", "Three"].map((subject) =>
        inboundMessage({ to: address, subject }),
      );
      for (const message of sent) await deliver(message.raw);
      const seen: FetchedMail[] = [];
      for (let round = 0; round < sent.length + 1; round += 1) {
        const batch = changes(await read(adapter, cursor, 2));
        expect(batch.messages.length).toBeLessThanOrEqual(2);
        seen.push(...batch.messages);
        cursor = batch.cursor;
        if (!batch.more) break;
      }
      expect(await messageIdsOf(seen)).toEqual(sent.map((message) => message.messageId));
    },
  },
  {
    id: "expired",
    title: "an expired cursor answers expired; resync re-reads only the given threads",
    async run({ adapter, address, deliver, expireCursors }, harness) {
      const cursor = await adapter.currentPosition();
      const ours = await adapter.send(outgoingMail(address));
      const reply = inboundMessage({
        to: address,
        subject: "Re: A question about your onboarding",
        inReplyTo: ours.messageId,
        references: [ours.messageId],
      });
      const other = inboundMessage({ to: address, subject: "Lunch on Friday?" });
      await deliver(reply.raw);
      await deliver(other.raw);
      await expireCursors();
      expect(await read(adapter, cursor)).toEqual({ kind: "expired" });

      const locator = {
        providerThreadId: harness.providerThreads ? ours.providerThreadId : null,
        messageIds: [ours.messageId],
      };
      const result = resyncResultSchema.parse(await adapter.resync([locator]));
      const ids = await messageIdsOf(result.messages);
      expect(ids).toContain(reply.messageId);
      expect(ids).not.toContain(other.messageId);
      const late = inboundMessage({ to: address, subject: "After the resync" });
      await deliver(late.raw);
      const after = changes(await read(adapter, result.cursor));
      expect(await messageIdsOf(after.messages)).toEqual([late.messageId]);
    },
  },
  {
    id: "rate-limited",
    title: "a rate limit is mail.rate_limited, and the retry loses nothing",
    async run(world) {
      const cursor = await world.adapter.currentPosition();
      const message = inboundMessage({ to: world.address, subject: "Rate limited" });
      await world.deliver(message.raw);
      world.failNext("rate_limited");
      await expectMailError(
        world,
        () => world.adapter.readChanges(cursor, READ),
        "mail.rate_limited",
      );
      const batch = changes(await read(world.adapter, cursor));
      expect(await messageIdsOf(batch.messages)).toEqual([message.messageId]);
    },
  },
  {
    id: "unavailable",
    title: "a server error or an unreachable server is mail.unavailable",
    async run(world) {
      world.failNext("unavailable");
      await expectMailError(world, () => world.adapter.currentPosition(), "mail.unavailable");
      await expect(world.adapter.currentPosition()).resolves.toEqual(expect.any(String));
    },
  },
];
