// CR-139: an imported CSV is read in the encoding a spreadsheet saved it in.
import { describe, expect, it } from "vitest";
import { decodeText } from "../src/lib/read-text.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("reading a file's text", () => {
  it("CR-139 reads UTF-8 with or without its mark, UTF-16 with its mark, else Windows-1252", () => {
    const cafe = new TextEncoder().encode("Café");
    expect(decodeText(cafe)).toBe("Café");
    expect(decodeText(bytes(0xef, 0xbb, 0xbf, ...cafe))).toBe("Café");
    expect(decodeText(bytes(0xff, 0xfe, 0x43, 0, 0xe9, 0))).toBe("Cé");
    expect(decodeText(bytes(0xfe, 0xff, 0, 0x43, 0, 0xe9))).toBe("Cé");
    // "Café" as Excel saves it on Windows: é is one byte, 0xE9.
    expect(decodeText(bytes(0x43, 0x61, 0x66, 0xe9))).toBe("Café");
  });
});
