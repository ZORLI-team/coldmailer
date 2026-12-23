// T-031 step 2 and 3: reading real-world MIME (the fixture set in
// @ce/testing/fixtures/mime): Message-IDs, threading headers, subjects
// without reply prefixes in several languages, and delivery status reports.
import { createLogger } from "@ce/core/logger";
import {
  delayedBounce,
  exchangeBounce,
  forward,
  gmailBounce,
  gmailReply,
  headerlessReply,
  newMessage,
  newsletter,
  outlookReply,
  postfixBounce,
  replyAll,
  type BounceInput,
} from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { parseMail } from "./parse.ts";
import { firstMessageId, messageIdsIn, subjectKeyOf } from "./subject.ts";

const logger = createLogger({ correlationId: "cor_test", sink: () => undefined });
const AT = Date.UTC(2100, 0, 4, 9);
const ME = { name: "Sam Rivera", address: "sam@outreach.example" };
const PRIYA = { name: "Priya Shah", address: "Priya.Shah@Northwind.example" };
const ARJUN = { name: "Arjun Mehta", address: "arjun@northwind.example" };
const OURS = "<msg_01jf8k2v3w4x5y6z7a8b9c0d1e@outreach.example>";

const bytes = (raw: string) => new TextEncoder().encode(raw);
const parse = async (raw: string) => {
  const mail = await parseMail(bytes(raw), logger);
  if (mail === null) throw new Error("not parsed");
  return mail;
};

describe("subjects and Message-IDs", () => {
  it("AC-F025-2 the subject key drops reply and forward prefixes in many languages, tags and case", () => {
    const key = "supplier payments at northwind";
    for (const subject of [
      "Supplier payments at Northwind",
      "Re: Supplier payments at Northwind",
      "RE: RE: Supplier payments at Northwind",
      "Fwd: Re: Supplier payments at Northwind",
      "AW: WG: Supplier payments at Northwind",
      "SV: Supplier payments at Northwind",
      "Re[2]: Supplier payments at Northwind",
      "[External] Re: Supplier payments at Northwind",
      "回复: Supplier payments at Northwind",
      "  Re:   Supplier   payments at Northwind ",
    ])
      expect(subjectKeyOf(subject)).toBe(key);
    expect(subjectKeyOf("Regarding payments")).toBe("regarding payments");
    expect(subjectKeyOf("")).toBe("");
  });

  it("AC-F025-2 Message-IDs are read as the <...> tokens a header holds; comments and junk are dropped", () => {
    expect(firstMessageId(`${OURS} (Priya's message of Monday)`)).toBe(OURS);
    expect(messageIdsIn(`<a@x.example>\r\n <b@y.example>  <not an id>`)).toEqual([
      "<a@x.example>",
      "<b@y.example>",
    ]);
    expect(firstMessageId("bare@x.example")).toBe("<bare@x.example>");
    expect(firstMessageId("no id here")).toBeNull();
    expect(firstMessageId(undefined)).toBeNull();
  });
});

describe("real-world MIME", () => {
  it("AC-F025-2 replies from Gmail, Outlook and Apple Mail keep their threading headers, sender and recipients", async () => {
    const input = {
      from: PRIYA,
      to: ME,
      subject: "Supplier payments",
      inReplyTo: OURS,
      references: ["<older@outreach.example>"],
      text: "Tell me more.",
      quote: "Worth a short call?",
      at: AT,
    };
    for (const fixture of [
      gmailReply(input),
      outlookReply(input),
      replyAll({ ...input, cc: [ARJUN] }),
    ]) {
      const mail = await parse(fixture.raw);
      expect(mail).toMatchObject({
        rfcMessageId: fixture.messageId,
        inReplyTo: OURS,
        references: ["<older@outreach.example>", OURS],
        from: "priya.shah@northwind.example",
        to: [ME.address],
        subjectKey: "supplier payments",
        report: null,
      });
      expect(mail.date).not.toBeNull();
    }
    expect((await parse(replyAll({ ...input, cc: [ARJUN] }).raw)).cc).toEqual([ARJUN.address]);
    // CR-139: a Reply-To is kept, lower case, for the reply's recipients.
    const routed = gmailReply(input).raw.replace(
      "\r\n",
      "\r\nReply-To: Deals <Deals@Northwind.example>\r\n",
    );
    expect((await parse(routed)).replyTo).toEqual(["deals@northwind.example"]);
    expect((await parse(gmailReply(input).raw)).replyTo).toEqual([]);
  });

  it("AC-F025-2 an encoded German reply without threading headers keeps only its subject and sender", async () => {
    const mail = await parse(
      headerlessReply({
        from: PRIYA,
        to: ME,
        subject: "Zahlungen für Lieferanten",
        text: "Gerne.",
        at: AT,
      }).raw,
    );
    expect(mail).toMatchObject({
      inReplyTo: null,
      references: [],
      subject: "AW: Zahlungen für Lieferanten",
      subjectKey: "zahlungen für lieferanten",
    });
  });

  it("AC-F025-2 a forward with the mailbox in Cc references the forwarded message", async () => {
    const fixture = forward({
      from: PRIYA,
      to: ARJUN,
      cc: [ME],
      original: { from: ME, subject: "Supplier payments", messageId: OURS, text: "Hi", at: AT },
      note: "Arjun, for you.",
      at: AT,
    });
    expect(await parse(fixture.raw)).toMatchObject({
      references: [OURS],
      to: [ARJUN.address],
      cc: [ME.address],
      subjectKey: "supplier payments",
    });
  });

  it("AC-F025-1 newsletters and personal mail parse like any message; a missing Message-ID is made from the bytes", async () => {
    const letter = newsletter({ from: ARJUN, to: ME, subject: "Weekly", at: AT });
    expect((await parse(letter.raw)).rfcMessageId).toBe(letter.messageId);
    const raw = newMessage({
      from: PRIYA,
      to: ME,
      subject: "Hi",
      text: "Hi",
      at: AT,
      withoutMessageId: true,
    }).raw;
    const [first, second] = [await parse(raw), await parse(raw)];
    expect(first.rfcMessageId).toMatch(/^<[0-9a-f]{64}@no-message-id\.invalid>$/);
    expect(second.rfcMessageId).toBe(first.rfcMessageId);
  });

  it("AC-F025-3 delivery reports from Postfix, Gmail and Exchange name the bounced message and recipient", async () => {
    const input: BounceInput = {
      mailbox: ME,
      original: { messageId: OURS, to: PRIYA, subject: "Supplier payments", at: AT },
      at: AT,
    };
    const address = "priya.shah@northwind.example";
    const hard = { address, original: address, kind: "hard" };
    expect((await parse(postfixBounce(input).raw)).report).toEqual({
      bouncedMessageId: OURS,
      recipients: [{ ...hard, status: "5.1.1" }],
    });
    expect((await parse(gmailBounce(input).raw)).report).toEqual({
      bouncedMessageId: OURS,
      recipients: [{ ...hard, original: null, status: "5.1.1" }],
    });
    expect((await parse(exchangeBounce(input).raw)).report).toEqual({
      bouncedMessageId: OURS,
      recipients: [{ ...hard, status: "5.1.10" }],
    });
    expect((await parse(delayedBounce(input).raw)).report).toEqual({
      bouncedMessageId: OURS,
      recipients: [{ address, original: null, kind: "soft", status: "4.4.7" }],
    });
    const reply = gmailReply({
      from: PRIYA,
      to: ME,
      subject: "x",
      inReplyTo: OURS,
      text: "x",
      at: AT,
    });
    expect((await parse(reply.raw)).report).toBeNull();
  });
});
