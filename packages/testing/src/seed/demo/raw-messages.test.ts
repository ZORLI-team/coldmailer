// T-037: the demo messages' raw copies in R2, so the inbox's reading pane
// shows each message's text: one object per demo message at the key its
// row names, a plain-text message postal-mime reads back with its subject,
// sender and body, and replies threaded to the cold email.
import { createDatabase, messages } from "@ce/db";
import PostalMime from "postal-mime";
import { describe, expect, it } from "vitest";
import { sqliteD1 } from "./fixtures/sqlite-d1.ts";
import { demoRawKey, seedDemoRawMessages } from "./raw-messages.ts";
import { seedDemoDatabase } from "./seed.ts";

const NOW = Date.UTC(2026, 10, 15);
const now = () => NOW;

describe("demo raw messages", () => {
  it("T-037 stores each demo message's raw copy at the key its row names", async () => {
    const db = createDatabase(sqliteD1().d1, { now });
    const result = await seedDemoDatabase(db, { now });
    const stored = new Map<string, string>();
    const written = await seedDemoRawMessages(
      {
        put: (key, value) => {
          stored.set(key, value);
          return Promise.resolve(null);
        },
      },
      result,
    );
    const all = result.data.threads.flatMap((thread) => thread.messages);
    expect(written).toBe(all.length);
    const rows = await db.forWorkspace(result.workspaceId).select(messages);
    expect(rows.map((row) => row.rawKey).sort()).toEqual(
      all.map((message) => demoRawKey(result.workspaceId, message.id)).sort(),
    );
    const [thread] = result.data.threads;
    const [first, reply] = thread?.messages ?? [];
    if (thread === undefined || first === undefined || reply === undefined)
      throw new Error("the demo has no thread");
    const raw = stored.get(demoRawKey(result.workspaceId, reply.id)) ?? "";
    const email = await PostalMime.parse(raw);
    expect(email.subject).toBe(`Re: ${thread.subject}`);
    expect(email.from?.address).toBe(reply.from.email);
    expect(email.inReplyTo).toBe(`<${first.id.toLowerCase()}@example.com>`);
    expect(email.text?.trim().replace(/\r\n/g, "\n")).toBe(reply.body);
  });
});
