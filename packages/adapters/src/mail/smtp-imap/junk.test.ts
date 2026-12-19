// CR-139: the SMTP and IMAP adapter reads the Junk folder as received mail,
// so a reply filed as spam before the sync read it still stops follow-ups.
// A cursor written before Junk was read starts it from now.
import { describe, expect, it } from "vitest";
import { inboundMessage, messageIdsOf } from "../contract/test/messages.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import { smtpImapWorld, SAM } from "./fixtures/smtp-imap-world.ts";

const READ = { limit: 50 };

async function changes(world: ReturnType<typeof smtpImapWorld>, cursor: string) {
  const batch = await world.adapter.readChanges(cursor, READ);
  if (batch.kind !== "changes") throw new Error("expired");
  return batch;
}

describe("the Junk folder", () => {
  it("CR-139 a reply in Junk is read as received mail, in date order with the inbox", async () => {
    const world = smtpImapWorld();
    const cursor = await world.adapter.currentPosition();
    const junked = inboundMessage({ to: SAM, subject: "Filed as spam" });
    const kept = inboundMessage({ to: SAM, subject: "In the inbox" });
    await world.servers.deliver(SAM, junked.raw, "Junk");
    world.clock.advance(60_000);
    await world.deliver(kept.raw);
    const batch = await changes(world, cursor);
    expect(await messageIdsOf(batch.messages)).toEqual([junked.messageId, kept.messageId]);
    const junk = world.servers.folder(SAM, "Junk");
    expect(batch.messages[0]).toMatchObject({
      providerMessageId: `junk:${String(junk.uidValidity)}:1`,
      folder: "inbox",
    });
    expect(decodeCursor(batch.cursor)?.junk).toEqual({ uidValidity: junk.uidValidity, lastUid: 1 });
    expect((await changes(world, batch.cursor)).messages).toEqual([]);
  });

  it("CR-139 a cursor from before starts Junk from now, then reads it", async () => {
    const world = smtpImapWorld();
    const position = decodeCursor(await world.adapter.currentPosition());
    if (position === null) throw new Error("no position");
    await world.servers.deliver(SAM, inboundMessage({ to: SAM, subject: "Old" }).raw, "Junk");
    const older = encodeCursor({ inbox: position.inbox, sent: position.sent });
    expect(decodeCursor(older)?.junk).toBeUndefined();
    const started = await changes(world, older);
    expect(started.messages).toEqual([]);
    const fresh = inboundMessage({ to: SAM, subject: "New" });
    await world.servers.deliver(SAM, fresh.raw, "Junk");
    expect(await messageIdsOf((await changes(world, started.cursor)).messages)).toEqual([
      fresh.messageId,
    ]);
  });
});
