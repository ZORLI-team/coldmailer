// T-065: the export's zip writer (AC-F052-1): deflated entries any zip
// reader opens, with the CRC-32 the format asks for.
import { describe, expect, it } from "vitest";
import { unzip } from "../fixtures/data-rights.ts";
import { crc32 } from "./crc32.ts";
import { StreamingZip } from "./zip-stream.ts";

/** The archive the export's own writer makes of `files`, whole. */
async function zip(files: readonly { name: string; data: Uint8Array }[]): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const archive = new StreamingZip({
    write(bytes) {
      parts.push(bytes.slice());
      return Promise.resolve();
    },
  });
  for (const { name, data } of files) await archive.add(name, [data]);
  await archive.finish();
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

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
