// CR-252: where a received message sits, asked by its Message-ID, against the
// fake Gmail and the fake IMAP host; nothing is marked or moved.
import { describe, expect, it } from "vitest";
import { gmailWorld, SAM } from "../gmail/fixtures/gmail-world.ts";
import { smtpImapWorld } from "../smtp-imap/fixtures/smtp-imap-world.ts";
import { findsPlaces } from "./placement.ts";
import { inboundMessage } from "./test/messages.ts";

describe("where a message landed", () => {
  it.each([
    [["INBOX", "UNREAD"], "inbox"],
    [["INBOX", "CATEGORY_PERSONAL"], "inbox"],
    [["INBOX", "CATEGORY_PROMOTIONS"], "tab"],
    [["SPAM"], "spam"],
    [["TRASH"], "elsewhere"],
    [["Label_7"], "elsewhere"],
  ])("CR-252 Gmail's labels %j are %s", async (labelIds, place) => {
    const world = gmailWorld();
    const mail = inboundMessage({ to: SAM, subject: "A placement test" });
    await world.gmail.deliver(SAM, mail.raw, labelIds);
    expect(await world.adapter.placeOf(mail.messageId)).toBe(place);
  });

  it("CR-252 over IMAP it is the inbox or Junk, and stays unread", async () => {
    const world = smtpImapWorld();
    const kept = inboundMessage({ to: SAM, subject: "Kept" });
    const junked = inboundMessage({ to: SAM, subject: "Junked" });
    await world.deliver(kept.raw);
    await world.servers.deliver(SAM, junked.raw, "Junk");
    expect(await world.adapter.placeOf(kept.messageId)).toBe("inbox");
    expect(await world.adapter.placeOf(junked.messageId)).toBe("spam");
    expect(world.servers.folder(SAM, "INBOX").messages[0]?.flags).toEqual([]);
  });

  it("CR-252 a message that has not arrived has no place yet", async () => {
    for (const { adapter } of [gmailWorld(), smtpImapWorld()]) {
      expect(findsPlaces(adapter)).toBe(true);
      expect(await adapter.placeOf("<not-here@trybrightside.example>")).toBeNull();
    }
  });
});
