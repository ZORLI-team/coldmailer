// T-069 (launch review, step 4): the connection hands out lines and counted
// bytes (IMAP literals) correctly however the server's answer is split into
// chunks, keeps nothing sent before STARTTLS, and reads a large answer that
// arrives in many small chunks without copying it again for every chunk.
import { describe, expect, it } from "vitest";
import type { TcpConnect, TcpSocket } from "../contract/types.ts";
import { MailConnection } from "./connection.ts";
import { AnswerBudget, IMAP_ANSWER_LIMITS } from "./limits.ts";

const encoder = new TextEncoder();
const SERVER = { host: "imap.chunked.test", port: 993, security: "tls" } as const;
const budget = () => new AnswerBudget(IMAP_ANSWER_LIMITS);

/** A socket whose server sends `chunks` in order, then `afterTls` once upgraded. */
function chunkedSocket(chunks: readonly Uint8Array[], afterTls: readonly Uint8Array[] = []) {
  function socket(parts: readonly Uint8Array[]): TcpSocket {
    let next = 0;
    return {
      readable: new ReadableStream<Uint8Array>({
        pull(controller) {
          const part = parts[next];
          next += 1;
          if (part === undefined) controller.close();
          else controller.enqueue(part);
        },
      }),
      writable: new WritableStream<Uint8Array>(),
      opened: Promise.resolve(),
      closed: Promise.resolve(),
      close: () => Promise.resolve(),
      startTls: () => socket(afterTls),
    };
  }
  const connect: TcpConnect = () => socket(chunks);
  return connect;
}

/** `text` split into pieces of `size` bytes. */
function pieces(text: string | Uint8Array, size: number): Uint8Array[] {
  const bytes = typeof text === "string" ? encoder.encode(text) : text;
  const parts: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) parts.push(bytes.slice(i, i + size));
  return parts;
}

describe("mail connection buffering", () => {
  it("reads lines split anywhere, a CRLF split across chunks included", async () => {
    const text = "* OK ready\r\nA1 OK done\r\n\r\nlast\r\n";
    for (const size of [1, 2, 3, 5, 64]) {
      const connection = await MailConnection.open(chunkedSocket(pieces(text, size)), SERVER);
      expect([
        await connection.readLine(budget()),
        await connection.readLine(budget()),
        await connection.readLine(budget()),
        await connection.readLine(budget()),
      ]).toEqual(["* OK ready", "A1 OK done", "", "last"]);
    }
  });

  it("reads a large literal sent in many small chunks, then the line after it", async () => {
    const literal = new Uint8Array(4_000_000);
    for (let i = 0; i < literal.length; i += 1) literal[i] = i % 251;
    const head = encoder.encode("* 1 FETCH (BODY[] {4000000}\r\n");
    const tail = encoder.encode(")\r\nA2 OK FETCH completed\r\n");
    const all = new Uint8Array(head.length + literal.length + tail.length);
    all.set(head);
    all.set(literal, head.length);
    all.set(tail, head.length + literal.length);
    const connection = await MailConnection.open(chunkedSocket(pieces(all, 1024)), SERVER);
    const started = performance.now();
    expect(await connection.readLine(budget())).toBe("* 1 FETCH (BODY[] {4000000}");
    const body = await connection.readBytes(literal.length, budget());
    const elapsed = performance.now() - started;
    expect(body.length === literal.length && body.every((byte, i) => byte === literal[i])).toBe(
      true,
    );
    expect(await connection.readLine(budget())).toBe(")");
    expect(await connection.readLine(budget())).toBe("A2 OK FETCH completed");
    // Copying the whole buffer for each chunk took about 1.1 s at 2 MB and grows with the square.
    expect(elapsed).toBeLessThan(1000);
  });

  it("keeps nothing the server sent before STARTTLS", async () => {
    const connect = chunkedSocket(
      [encoder.encode("220 Ready\r\n250 injected before TLS\r\n")],
      [encoder.encode("250 after TLS\r\n")],
    );
    const connection = await MailConnection.open(connect, { ...SERVER, security: "starttls" });
    expect(await connection.readLine(budget())).toBe("220 Ready");
    await connection.startTls();
    expect(await connection.readLine(budget())).toBe("250 after TLS");
  });
});
