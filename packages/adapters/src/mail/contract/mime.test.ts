import { describe, expect, it } from "vitest";
import { formatDate, renderMime } from "./mime.ts";
import { outgoingMail, readMessage } from "./test/index.ts";

const DATE = Date.UTC(2026, 10, 16, 9, 5, 7);

describe("renderMime", () => {
  it("AC-F019-1 writes the thread headers and the extra headers of an OutgoingMail", async () => {
    const mail = outgoingMail("sam@sender.example", {
      inReplyTo: "<b@prospect.example>",
      references: ["<a@sender.example>", "<b@prospect.example>"],
    });
    const raw = renderMime(mail, { date: DATE });
    expect(raw).toContain("Date: Mon, 16 Nov 2026 09:05:07 +0000\r\n");
    expect(raw).toContain("References: <a@sender.example>\r\n <b@prospect.example>\r\n");
    const read = await readMessage(raw);
    expect(read.messageId).toBe(mail.messageId);
    expect(read.inReplyTo).toBe("<b@prospect.example>");
    expect(read.references).toEqual(["<a@sender.example>", "<b@prospect.example>"]);
    expect(read.header("List-Unsubscribe-Post")).toBe("List-Unsubscribe=One-Click");
    expect(read.from).toBe("sam@sender.example");
  });

  it("encodes names, subjects and bodies outside ASCII, and renders the same bytes twice", async () => {
    const mail = outgoingMail("sam@sender.example", {
      from: { address: "sam@sender.example", name: "Sám, Sender" },
      to: [{ address: "dana@prospect.example", name: 'Dana "D" Prospect' }],
      subject: "Café à 10h ?",
      text: "Grüße\r\nSam",
      html: "<p>Grüße</p>",
    });
    const raw = renderMime(mail, { date: DATE });
    expect(raw).toBe(renderMime(mail, { date: DATE }));
    expect(raw).toContain('To: "Dana \\"D\\" Prospect" <dana@prospect.example>');
    expect(Array.from(raw, (char) => char.charCodeAt(0)).every((code) => code < 128)).toBe(true);
    expect(raw).toContain("multipart/alternative");
    const read = await readMessage(raw);
    expect(read.subject).toBe("Café à 10h ?");
    expect(read.text?.trim()).toBe("Grüße\nSam");
  });

  it("CR-139 splits a long subject outside ASCII into encoded words of at most 75 characters", async () => {
    const subject = "Ein längerer Betreff für Grüße aus München, mit 🙂 und noch etwas mehr Text";
    const raw = renderMime(outgoingMail("sam@sender.example", { subject }), { date: DATE });
    const words = raw.match(/=\?UTF-8\?B\?[^?]*\?=/g) ?? [];
    expect(words.length).toBeGreaterThan(1);
    for (const word of words) expect(word.length).toBeLessThanOrEqual(75);
    expect((await readMessage(raw)).subject).toBe(subject);
  });

  it("refuses a line break in a header and a reserved header among the extras", () => {
    const base = outgoingMail("sam@sender.example");
    expect(() =>
      renderMime({ ...base, subject: "Hi\r\nBcc: x@y.example" }, { date: DATE }),
    ).toThrow();
    expect(() =>
      renderMime({ ...base, headers: { Bcc: "x@y.example" } }, { date: DATE }),
    ).toThrow();
    expect(() => renderMime({ ...base, messageId: "not-an-id" }, { date: DATE })).toThrow();
  });

  it("formats dates as RFC 5322 in UTC", () => {
    expect(formatDate(Date.UTC(2027, 0, 3, 23, 59, 59))).toBe("Sun, 03 Jan 2027 23:59:59 +0000");
  });
});
