// CR-123 PERF-3: an open thread reads only the head of each raw copy, a few
// at a time: the text of a message with a large attachment still shows, no
// read asks for more than THREAD_RAW_READ_MAX_BYTES, and no more than
// THREAD_READ_CONCURRENCY reads run at once. Local R2.
import {
  THREAD_RAW_READ_MAX_BYTES,
  THREAD_READ_CONCURRENCY,
  TRIAGE_TEXT_MAX_CHARACTERS,
} from "@ce/core/constants";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { readShown, type BlobReader } from "../triage/read.ts";
import { textsOf } from "./thread.ts";

function withAttachment(text: string, bytes: number): string {
  const attachment = btoa("A".repeat(bytes)).replace(/.{76}/g, "$&\r\n");
  return [
    "From: ana@example.com",
    "To: sam@example.com",
    "Subject: The report",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="part"',
    "",
    "--part",
    "Content-Type: text/plain; charset=utf-8",
    "",
    text,
    "--part",
    'Content-Type: application/pdf; name="report.pdf"',
    'Content-Disposition: attachment; filename="report.pdf"',
    "Content-Transfer-Encoding: base64",
    "",
    attachment,
    "--part--",
    "",
  ].join("\r\n");
}

describe("reading a thread's messages", () => {
  it("CR-123 PERF-3 reads the head of each copy, a few at a time, and still finds the text", async () => {
    const key = `raw/test/${crypto.randomUUID()}.eml`;
    await env.BLOBS.put(key, withAttachment("Here is the report you asked for.", 2_000_000));
    let running = 0;
    let most = 0;
    const lengths: number[] = [];
    const blobs: BlobReader = {
      get: async (name: string, options?: R2GetOptions) => {
        running += 1;
        most = Math.max(most, running);
        const range = options?.range as { length?: number } | undefined;
        lengths.push(range?.length ?? Number.POSITIVE_INFINITY);
        await new Promise((resolve) => setTimeout(resolve, 5));
        try {
          return await env.BLOBS.get(name, options);
        } finally {
          running -= 1;
        }
      },
    };
    const keys = [...Array.from({ length: 14 }, () => key), null, `raw/test/missing.eml`];
    const texts = await textsOf(blobs, keys);
    expect(texts.slice(0, 14)).toEqual(Array(14).fill("Here is the report you asked for."));
    expect(texts.slice(14)).toEqual([null, null]);
    expect(most).toBeLessThanOrEqual(THREAD_READ_CONCURRENCY);
    expect(Math.max(...lengths)).toBe(THREAD_RAW_READ_MAX_BYTES);
  });

  it("CR-139 the reading pane shows a message's line breaks, signature and whole length, without the quoted history", async () => {
    const key = `raw/test/${crypto.randomUUID()}.eml`;
    const long = "word ".repeat(TRIAGE_TEXT_MAX_CHARACTERS / 4).trim();
    const text = [
      "Hi Sam,",
      "",
      long,
      "",
      "--",
      "Ana Ruiz",
      "Head of Finance",
      "",
      "On Mon, 16 Nov 2026 at 09:30, Sam <sam@example.com> wrote:",
      "> The earlier message",
    ].join("\r\n");
    await env.BLOBS.put(key, withAttachment(text, 10));
    const [shown] = await textsOf(env.BLOBS, [key], readShown);
    expect(shown).toContain("--\nAna Ruiz\nHead of Finance");
    expect(shown).toContain(long);
    expect(shown).not.toContain("The earlier message");
    const [classified] = await textsOf(env.BLOBS, [key]);
    expect(classified).not.toContain("Ana Ruiz");
  });
});
