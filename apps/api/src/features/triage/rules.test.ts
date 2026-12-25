// T-033: header rules (AC-F027-1), reply cleaning and the intent table
// (AC-F027-4), as pure functions.
import { autoReply, gmailReply, outlookReply } from "@ce/testing/fixtures/mime";
import { describe, expect, it } from "vitest";
import { cleanReply, clip, textFromHtml } from "./clean.ts";
import { NOT_NOW_FOLLOW_UP_DAYS } from "@ce/core/constants";
import { dayAfter, INTENT_TABLE, planFor, TRIAGE_INTENTS } from "./intents.ts";
import { readRaw } from "./read.ts";
import { headerVerdict, isAutomatic, type MailHeaders } from "./rules.ts";

const AT = Date.UTC(2026, 10, 16, 9);
const prospect = { name: "Priya Shah", address: "priya@northwind.example" };
const me = { name: "Sam Rivera", address: "sam@outreach.example" };

function headers(entries: Record<string, string>): MailHeaders {
  return new Map(Object.entries(entries).map(([name, value]) => [name, [value]]));
}

describe("header rules", () => {
  it("AC-F027-1 a delivery report is a bounce, before anything else is read", () => {
    expect(headerVerdict({ bounce: true, headers: headers({}), subject: "Hello" })).toBe("bounce");
    expect(
      headerVerdict({
        bounce: true,
        headers: headers({ "auto-submitted": "auto-replied" }),
        subject: "",
      }),
    ).toBe("bounce");
  });

  it("AC-F027-1 Auto-Submitted, X-Autoreply, X-Autorespond and Precedence mark an automatic reply", () => {
    const marked: Record<string, string>[] = [
      { "auto-submitted": "auto-replied" },
      { "auto-submitted": "auto-generated" },
      { "x-autoreply": "yes" },
      { "x-autorespond": "1" },
      { precedence: "auto_reply" },
      { precedence: "Bulk" },
      { precedence: "junk" },
    ];
    for (const each of marked) expect(isAutomatic(headers(each)), JSON.stringify(each)).toBe(true);
    const plain: Record<string, string>[] = [
      { "auto-submitted": "no" },
      { precedence: "first-class" },
      {},
    ];
    for (const each of plain) expect(isAutomatic(headers(each)), JSON.stringify(each)).toBe(false);
  });

  it("AC-F027-1 an out-of-office from a mail server is recognised by its headers", async () => {
    const read = await readRaw(
      new TextEncoder().encode(
        autoReply({
          from: prospect,
          to: me,
          subject: "Hello",
          inReplyTo: "<a@b>",
          text: "Away until 1 Dec.",
          at: AT,
        }).raw,
      ),
    );
    expect(headerVerdict({ bounce: false, headers: read.headers, subject: read.subject })).toBe(
      "auto_reply",
    );
  });

  it("AC-F027-1 mail to the List-Unsubscribe mailto is an unsubscribe; a plain reply is left to the classifier", () => {
    const none = headers({});
    expect(headerVerdict({ bounce: false, headers: none, subject: "unsubscribe" })).toBe(
      "unsubscribe",
    );
    expect(headerVerdict({ bounce: false, headers: none, subject: "Re: Unsubscribe" })).toBe(
      "unsubscribe",
    );
    expect(
      headerVerdict({ bounce: false, headers: none, subject: "Re: Quick question" }),
    ).toBeNull();
  });

  it("CR-139 a mailto unsubscribe the mail client marked Auto-Submitted is still an unsubscribe", () => {
    const marked = headers({ "auto-submitted": "auto-generated" });
    expect(headerVerdict({ bounce: false, headers: marked, subject: "unsubscribe" })).toBe(
      "unsubscribe",
    );
  });
});

describe("cleaning a reply", () => {
  it("keeps the newest text of a Gmail reply, without the quoted email", async () => {
    const raw = gmailReply({
      from: prospect,
      to: me,
      subject: "Invoices at Northwind",
      inReplyTo: "<cold@outreach.example>",
      text: "Sounds good, send me the details.\n\nPriya",
      quote: "Hi Priya, worth a quick look?\nSam",
      at: AT,
    }).raw;
    const read = await readRaw(new TextEncoder().encode(raw));
    expect(read.text).toBe("Sounds good, send me the details.\n\nPriya");
    expect(read.subject).toBe("Re: Invoices at Northwind");
  });

  it("cuts an Outlook reply at its header block", async () => {
    const raw = outlookReply({
      from: prospect,
      to: me,
      subject: "Invoices",
      inReplyTo: "<cold@outreach.example>",
      text: "Not my area, talk to Arjun.",
      quote: "Hi Priya, worth a quick look?",
      at: AT,
    }).raw;
    expect((await readRaw(new TextEncoder().encode(raw))).text).toBe("Not my area, talk to Arjun.");
  });

  it("drops quote marks, signatures, footers and translated attributions", () => {
    expect(cleanReply("Yes please.\n> Hi Priya\n> worth a look?")).toBe("Yes please.");
    expect(cleanReply("Call me Tuesday.\n-- \nPriya Shah\nCFO")).toBe("Call me Tuesday.");
    expect(cleanReply("Ok.\r\n\r\nSent from my iPhone")).toBe("Ok.");
    expect(cleanReply("Gerne.\n\nAm 16.11.2026 um 09:00 schrieb Sam <s@x.example>:\n> Hallo")).toBe(
      "Gerne.",
    );
    expect(cleanReply("Oui.\nLe lun. 16 nov. 2026, Sam a écrit :\n> Bonjour")).toBe("Oui.");
    expect(
      cleanReply("Thanks.\nOn Mon, 16 Nov 2026 at 09:00, Sam Rivera\n<sam@x.example> wrote:\n> Hi"),
    ).toBe("Thanks.");
    expect(cleanReply("No.\n-----Original Message-----\nFrom: Sam")).toBe("No.");
    expect(cleanReply("No.\nFrom: Sam Rivera\nSent: Monday\nTo: Priya")).toBe("No.");
    expect(cleanReply("From: next week I own this.")).toBe("From: next week I own this.");
  });

  it("cuts long text and reads HTML-only mail as text", () => {
    expect(clip("a".repeat(5000)).endsWith(" [cut]")).toBe(true);
    expect(clip("short")).toBe("short");
    expect(
      textFromHtml(
        "<style>p{}</style><p>Yes&nbsp;please &amp; thanks</p><br><blockquote>old</blockquote>",
      ).trim(),
    ).toBe("Yes please & thanks");
  });
});

describe("the intent table", () => {
  it("AC-F027-4 each intent runs its actions from the intent table", () => {
    expect(Object.keys(INTENT_TABLE).sort()).toEqual([...TRIAGE_INTENTS].sort());
    const rows = Object.fromEntries(
      TRIAGE_INTENTS.map((intent) => [
        intent,
        [INTENT_TABLE[intent].actions, INTENT_TABLE[intent].reply],
      ]),
    );
    expect(rows).toEqual({
      interested: [["stop_company", "notify_owner"], "full"],
      meeting_request: [["stop_company", "notify_owner"], "full"],
      question: [["stop_company"], "full"],
      objection: [["stop_contact"], "full"],
      not_now: [["stop_contact", "follow_up"], "short"],
      not_interested: [["stop_contact", "close_contact"], "none"],
      out_of_office: [["pause_contact"], "none"],
      referral: [["stop_contact", "create_referral"], "short"],
      wrong_person: [["stop_contact", "create_referral"], "full"],
      unsubscribe: [["suppress", "stop_contact"], "none"],
      auto_reply: [[], "none"],
      bounce: [[], "none"],
    });
  });

  it("AC-F027-4 an out-of-office resumes the day after its return date; not now follows up on its date", () => {
    const details = {
      questions: [],
      proposedTimes: [],
      returnDate: "2026-12-31",
      referral: null,
      followUpDate: "2027-03-01",
      language: "en",
    };
    const now = Date.parse("2026-12-01T10:00:00Z");
    expect(planFor("out_of_office", details, now)).toMatchObject({
      resumeOn: "2027-01-01",
      followUpOn: null,
    });
    expect(planFor("not_now", details, now)).toMatchObject({
      resumeOn: null,
      followUpOn: "2027-03-01",
    });
    expect(planFor("out_of_office", null, now)).toMatchObject({ resumeOn: null });
    expect(dayAfter("2028-02-28")).toBe("2028-02-29");
  });

  it("CR-190 not now without a day, or with one already past, follows up after NOT_NOW_FOLLOW_UP_DAYS", () => {
    const now = Date.parse("2026-12-01T10:00:00Z");
    const later = new Date(now + NOT_NOW_FOLLOW_UP_DAYS * 86_400_000).toISOString().slice(0, 10);
    const named = (followUpDate: string | null) =>
      planFor(
        "not_now",
        {
          questions: [],
          proposedTimes: [],
          returnDate: null,
          referral: null,
          followUpDate,
          language: null,
        },
        now,
      ).followUpOn;
    expect(planFor("not_now", null, now).followUpOn).toBe(later);
    expect(named(null)).toBe(later);
    expect(named("2026-11-30")).toBe(later);
    expect(named("2026-12-01")).toBe("2026-12-01");
    expect(planFor("interested", null, now).followUpOn).toBeNull();
  });
});
