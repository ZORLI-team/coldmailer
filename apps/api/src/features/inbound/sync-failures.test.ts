// CR-139: replies the inbound sync used to miss or stall on. A Gmail reply
// archived, filtered or marked as spam is still read; a message that fails
// to store in every run is skipped after SYNC_MESSAGE_ATTEMPTS_MAX runs
// instead of stopping the mailbox's reading; failing runs are kept on the
// mailbox's sync state. Local D1 and R2, a fake clock, the fake Gmail and
// the fake SMTP and IMAP servers.
import { SYNC_MESSAGE_ATTEMPTS_MAX } from "@ce/core/constants";
import { eq, mailboxSyncs } from "@ce/db";
import { gmailReply } from "@ce/testing/fixtures/mime";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catchUpSyncs } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import { inboundSync, syncDeps } from "./context.ts";
import {
  connectedGmail,
  connectedSmtp,
  db,
  gmail,
  later,
  logs,
  provisionedWorkspace,
  sendCold,
  servers,
  syncedRows,
  useInbound,
  type ReadableMailbox,
  type SentCold,
} from "./fixtures/inbound.ts";

useInbound();

/** R2 that refuses every write while `failing` is set, as a message that cannot be stored. */
const storage = { failing: false };
const blobs = new Proxy(env.BLOBS, {
  get(target, key, receiver) {
    if (key === "put" && storage.failing)
      return () => Promise.reject(new Error("the raw copy could not be written"));
    const value: unknown = Reflect.get(target, key, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      const result: unknown = Reflect.apply(value, target, args);
      return result;
    };
  },
});

beforeAll(() => {
  catchUpSyncs.define(inboundSync(async (runtime) => ({ ...(await syncDeps(runtime)), blobs })));
});
afterAll(() => {
  storage.failing = false;
  catchUpSyncs.define(inboundSync());
});

function replyTo(mailbox: ReadableMailbox, cold: SentCold) {
  return gmailReply({
    from: cold.to,
    to: mailbox.me,
    subject: cold.subject,
    inReplyTo: cold.rfcMessageId,
    text: "Tell me more.",
    at: later(),
  });
}

async function syncState(mailbox: ReadableMailbox) {
  const [row] = await db()
    .forWorkspace(mailbox.workspaceId)
    .select(mailboxSyncs, { where: eq(mailboxSyncs.mailboxId, mailbox.mailboxId) });
  return row;
}

describe("replies the sync used to miss", () => {
  it("CR-139 a Gmail reply marked as spam or filtered past the inbox is still read", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedGmail(workspaceId);
    const spam = await sendCold(mailbox);
    const filtered = await sendCold(mailbox);
    await gmail.deliver(mailbox.address, replyTo(mailbox, spam).raw, ["SPAM"]);
    await gmail.deliver(mailbox.address, replyTo(mailbox, filtered).raw, ["Label_7"]);
    await mailbox.read();
    expect(await syncedRows(workspaceId)).toHaveLength(2);
  });

  it("CR-139 a message that fails to store is read again, then skipped after SYNC_MESSAGE_ATTEMPTS_MAX runs; the failing runs show on the sync state", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    await servers.deliver(mailbox.address, replyTo(mailbox, cold).raw);
    const before = await syncState(mailbox);
    storage.failing = true;
    try {
      for (let run = 1; run < SYNC_MESSAGE_ATTEMPTS_MAX; run += 1) {
        await mailbox.read();
        expect(await syncState(mailbox)).toMatchObject({
          cursor: before?.cursor,
          heldAttempts: run,
          lastErrorCode: "internal.unexpected",
        });
      }
      const failing = await syncState(mailbox);
      expect(failing?.failingSince).not.toBeNull();
      await mailbox.read();
    } finally {
      storage.failing = false;
    }
    expect(await syncState(mailbox)).toMatchObject({
      heldMessageId: null,
      heldAttempts: 0,
      failingSince: null,
      lastErrorCode: null,
    });
    expect((await syncState(mailbox))?.cursor).not.toBe(before?.cursor);
    expect(await syncedRows(workspaceId)).toEqual([]);
    expect(logs.some((line) => line.includes("message skipped"))).toBe(true);
  });
});
