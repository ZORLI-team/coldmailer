// CR-139: the Microsoft 365 adapter reads received mail in Junk Email and
// Archive as well as the inbox, so a reply marked as junk is still read. A
// mailbox without an Archive folder is read without it, and a cursor issued
// before these folders were read starts them from now.
import { describe, expect, it } from "vitest";
import { inboundMessage } from "../contract/test/messages.ts";
import { decodeCursor, encodeCursor } from "./cursor.ts";
import { SAM, graphWorld } from "./fixtures/graph-world.ts";

const READ = { limit: 50 };

async function changes(world: ReturnType<typeof graphWorld>, cursor: string) {
  const batch = await world.adapter.readChanges(cursor, READ);
  if (batch.kind !== "changes") throw new Error("expired");
  return batch;
}

describe("the folders the Microsoft 365 adapter reads", () => {
  it("CR-139 reads a reply in Junk Email as received mail; a missing Archive folder is kept as none", async () => {
    const world = graphWorld();
    const cursor = await world.adapter.currentPosition();
    expect(decodeCursor(cursor)).toMatchObject({ archive: null });
    expect(decodeCursor(cursor)?.junk).not.toBeNull();
    await world.graph.deliver(SAM, inboundMessage({ to: SAM, subject: "Junked" }).raw, "junkemail");
    const batch = await changes(world, cursor);
    expect(batch.messages.map((message) => message.folder)).toEqual(["inbox"]);
    expect((await changes(world, batch.cursor)).messages).toEqual([]);
  });

  it("CR-139 a cursor from before starts Junk Email from now, then reads it", async () => {
    const world = graphWorld();
    const position = decodeCursor(await world.adapter.currentPosition());
    if (position === null) throw new Error("no position");
    const older = encodeCursor({ inbox: position.inbox, sent: position.sent });
    const started = await changes(world, older);
    expect(started.messages).toEqual([]);
    expect(decodeCursor(started.cursor)?.junk).toEqual(expect.objectContaining({ skip: 0 }));
    await world.graph.deliver(SAM, inboundMessage({ to: SAM, subject: "Junked" }).raw, "junkemail");
    expect((await changes(world, started.cursor)).messages).toHaveLength(1);
  });
});
