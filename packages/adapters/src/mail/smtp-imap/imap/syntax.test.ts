// T-026: the IMAP syntax the client reads and writes (RFC 3501).
import { describe, expect, it } from "vitest";
import { LITERAL_MARK, parseInternalDate, quote, textOf, tokenize, uidSet } from "./syntax.ts";

describe("IMAP syntax", () => {
  it("T-026 reads atoms, strings, lists, NIL, sections and literals", () => {
    const literal = new TextEncoder().encode("Subject: Hi\r\n");
    const tokens = tokenize(
      `1 FETCH (UID 7 FLAGS (\\Seen) INTERNALDATE "16-Nov-2026 09:30:00 +0100" BODY[HEADER.FIELDS (SUBJECT)] ${LITERAL_MARK}0 X NIL "a \\"b\\"")`,
      [literal],
    );
    expect(tokens[0]).toEqual({ t: "atom", v: "1" });
    const items = tokens[2]?.t === "list" ? tokens[2].v : [];
    expect(items[0]).toEqual({ t: "atom", v: "UID" });
    expect(items[3]).toEqual({ t: "list", v: [{ t: "atom", v: "\\Seen" }] });
    expect(items[6]).toEqual({ t: "atom", v: "BODY[HEADER.FIELDS (SUBJECT)]" });
    expect(items[7]).toEqual({ t: "lit", v: literal });
    expect(textOf(items[9])).toBeNull();
    expect(textOf(items[10])).toBe('a "b"');
  });

  it("T-026 quotes, builds UID sets and reads INTERNALDATE with its zone", () => {
    expect(quote('Sent "old"\\x')).toBe('"Sent \\"old\\"\\\\x"');
    expect(uidSet([9, 3, 4, 5, 11, 12])).toBe("3:5,9,11:12");
    expect(uidSet([])).toBe("");
    expect(parseInternalDate("16-Nov-2026 09:30:00 +0100")).toBe(Date.UTC(2026, 10, 16, 8, 30));
    expect(parseInternalDate(" 6-Nov-2026 09:30:00 -0030")).toBe(Date.UTC(2026, 10, 6, 10, 0));
    expect(parseInternalDate("yesterday")).toBeNull();
  });
});
