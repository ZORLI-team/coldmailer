// T-086 (CR-100): an SMTP or IMAP server's answer is read up to its cap and
// no further. An answer just under each cap is read; one over it fails as
// `mail.answer_too_large`, closes the socket and says nothing of what the
// server sent; a literal over its cap is refused before any of it is read.
import {
  IMAP_ANSWER_MAX_BYTES,
  IMAP_LINE_MAX_BYTES,
  IMAP_LITERAL_MAX_BYTES,
  SMTP_REPLY_MAX_BYTES,
} from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { describe, expect, it } from "vitest";
import type { MailServerAddress, TcpConnect, TcpSocket } from "../contract/types.ts";
import { ImapSession } from "./imap/session.ts";
import { bytesOf } from "./imap/syntax.ts";
import { MAIL_ANSWER_ERRORS } from "./limits.ts";
import { SmtpSession } from "./smtp/session.ts";

const encoder = new TextEncoder();
const SMTP: MailServerAddress = { host: "smtp.huge.test", port: 465, security: "tls" };
const IMAP: MailServerAddress = { host: "imap.huge.test", port: 993, security: "tls" };
const CHUNK_BYTES = 1 << 20;

interface FakeServer {
  readonly connect: TcpConnect;
  /** Chunks the client has taken so far. */
  readonly reads: () => number;
  readonly closed: () => boolean;
}

/**
 * A socket whose server sends what `chunks` yields, in order, whatever the
 * client writes; it records the chunks taken and whether it was closed.
 */
function fakeServer(chunks: () => Iterator<Uint8Array>): FakeServer {
  let reads = 0;
  let closed = false;
  const socket = (): TcpSocket => {
    const source = chunks();
    return {
      readable: new ReadableStream<Uint8Array>({
        pull(controller) {
          const next = source.next();
          if (next.done === true) controller.close();
          else {
            reads += 1;
            controller.enqueue(next.value);
          }
        },
      }),
      writable: new WritableStream<Uint8Array>(),
      opened: Promise.resolve(),
      closed: Promise.resolve(),
      close: () => {
        closed = true;
        return Promise.resolve();
      },
      startTls: socket,
    };
  };
  return { connect: () => socket(), reads: () => reads, closed: () => closed };
}

/** `parts` sent in chunks of at most CHUNK_BYTES. */
function* sent(...parts: (string | Uint8Array)[]): Generator<Uint8Array> {
  for (const part of parts) {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    for (let i = 0; i < bytes.length; i += CHUNK_BYTES) yield bytes.subarray(i, i + CHUNK_BYTES);
  }
}

/** A line of exactly `bytes` bytes (CRLF not counted) starting with `head`. */
function lineOf(head: string, bytes: number): string {
  return `${head}${"x".repeat(bytes - head.length)}\r\n`;
}

async function failure(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof AppError)) throw new Error("expected an AppError");
  return error;
}

function expectTooLarge(error: AppError, server: MailServerAddress, limitBytes: number): void {
  expect(error.code).toBe(MAIL_ANSWER_ERRORS.tooLarge.code);
  expect(error.kind).toBe("retryable");
  expect(error.message).toContain(server.host);
  expect(error.message).toContain(String(limitBytes));
  expect(error.message).not.toContain("xxxx");
  expect(error.details).toEqual({ server: server.host, limitBytes });
}

describe("SMTP reply size cap", () => {
  it("reads a reply of exactly SMTP_REPLY_MAX_BYTES, its lines and CRLFs together", async () => {
    const half = SMTP_REPLY_MAX_BYTES / 2;
    const server = fakeServer(() =>
      sent(lineOf("220-", half - 2), lineOf("220 ", half - 2), "250 smtp.huge.test\r\n"),
    );
    const session = await SmtpSession.open(server.connect, SMTP, "client.test");
    expect(server.closed()).toBe(false);
    await session.close();
  });

  it("closes the connection on a reply one byte over, with mail.answer_too_large", async () => {
    const half = SMTP_REPLY_MAX_BYTES / 2;
    const server = fakeServer(() =>
      sent(lineOf("220-", half - 2), lineOf("220 ", half - 1), "250 smtp.huge.test\r\n"),
    );
    const error = await failure(SmtpSession.open(server.connect, SMTP, "client.test"));
    expectTooLarge(error, SMTP, SMTP_REPLY_MAX_BYTES);
    expect(server.closed()).toBe(true);
  });

  it("stops reading a line that never ends soon after it passes the cap", async () => {
    const server = fakeServer(function* endless() {
      for (;;) yield encoder.encode("x".repeat(CHUNK_BYTES / 16));
    });
    const error = await failure(SmtpSession.open(server.connect, SMTP, "client.test"));
    expectTooLarge(error, SMTP, SMTP_REPLY_MAX_BYTES);
    expect(server.closed()).toBe(true);
    expect(server.reads()).toBeLessThanOrEqual(3);
  });
});

describe("IMAP answer size caps", () => {
  it("reads a line of exactly IMAP_LINE_MAX_BYTES", async () => {
    const server = fakeServer(() => sent(lineOf("* OK ", IMAP_LINE_MAX_BYTES)));
    const session = await ImapSession.open(server.connect, IMAP);
    expect(server.closed()).toBe(false);
    await session.close();
  });

  it("closes the connection on a line one byte longer, with mail.answer_too_large", async () => {
    const server = fakeServer(() => sent(lineOf("* OK ", IMAP_LINE_MAX_BYTES + 1)));
    const error = await failure(ImapSession.open(server.connect, IMAP));
    expectTooLarge(error, IMAP, IMAP_LINE_MAX_BYTES);
    expect(server.closed()).toBe(true);
  });

  it("reads a literal of exactly IMAP_LITERAL_MAX_BYTES sent in small chunks", async () => {
    const literal = new Uint8Array(IMAP_LITERAL_MAX_BYTES).fill(120);
    literal[literal.length - 1] = 121;
    const server = fakeServer(() =>
      sent(
        "* OK ready\r\n",
        `* 1 FETCH (UID 1 BODY[] {${String(literal.length)}}\r\n`,
        literal,
        ")\r\nc1 OK FETCH completed\r\n",
      ),
    );
    const session = await ImapSession.open(server.connect, IMAP);
    const answer = await session.expectOk(["UID FETCH 1 (BODY.PEEK[])"], "fetch");
    const items = answer.untagged[0]?.[2];
    const body = items?.t === "list" ? bytesOf(items.v[3]) : null;
    expect(body?.length).toBe(IMAP_LITERAL_MAX_BYTES);
    expect(body?.at(-1)).toBe(121);
    expect(server.closed()).toBe(false);
  });

  it("refuses a literal one byte larger before reading any of it", async () => {
    const server = fakeServer(() =>
      sent("* OK ready\r\n", `* 1 FETCH (UID 1 BODY[] {${String(IMAP_LITERAL_MAX_BYTES + 1)}}\r\n`),
    );
    const session = await ImapSession.open(server.connect, IMAP);
    const error = await failure(session.command(["UID FETCH 1 (BODY.PEEK[])"]));
    expectTooLarge(error, IMAP, IMAP_LITERAL_MAX_BYTES);
    expect(server.closed()).toBe(true);
  });

  it("closes the connection when one answer's literals together pass IMAP_ANSWER_MAX_BYTES", async () => {
    const each = IMAP_LITERAL_MAX_BYTES;
    const count = Math.ceil(IMAP_ANSWER_MAX_BYTES / each) + 1;
    let announced = 0;
    const server = fakeServer(function* answer() {
      yield* sent("* OK ready\r\n");
      for (let n = 1; n <= count; n += 1) {
        yield* sent(`* ${String(n)} FETCH (UID ${String(n)} BODY[] {${String(each)}}\r\n`);
        announced += 1;
        yield* sent(new Uint8Array(each), ")\r\n");
      }
      yield* sent("c1 OK FETCH completed\r\n");
    });
    const session = await ImapSession.open(server.connect, IMAP);
    const error = await failure(session.command(["UID FETCH 1:* (BODY.PEEK[])"]));
    expectTooLarge(error, IMAP, IMAP_ANSWER_MAX_BYTES);
    expect(server.closed()).toBe(true);
    expect(announced).toBeLessThan(count);
  });
});
