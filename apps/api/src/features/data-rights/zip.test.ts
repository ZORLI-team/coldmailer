// T-065: the export's zip writer (AC-F052-1): deflated entries any zip
// reader opens, with the CRC-32 the format asks for.
import { describe, expect, it } from "vitest";
import { unzip } from "./fixtures/data-rights.ts";
import { crc32, zip } from "./zip.ts";

describe("the zip writer", () => {
  it("AC-F052-1 writes files a reader gets back byte for byte", async () => {
    const encoder = new TextEncoder();
    const text = `${"row\n".repeat(500)}é ü`;
    const archive = await zip([
      { name: "manifest.json", data: encoder.encode('{"format":1}') },
      { name: "tables/empty.jsonl", data: new Uint8Array() },
      { name: "tables/rows.jsonl", data: encoder.encode(text) },
    ]);
    const files = await unzip(archive);
    expect([...files.keys()]).toEqual(["manifest.json", "tables/empty.jsonl", "tables/rows.jsonl"]);
    expect(files.get("tables/rows.jsonl")).toBe(text);
    expect(files.get("tables/empty.jsonl")).toBe("");
    expect(archive.length).toBeLessThan(text.length);
  });

  it("AC-F052-1 computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
});
