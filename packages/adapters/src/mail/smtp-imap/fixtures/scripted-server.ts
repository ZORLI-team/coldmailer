/**
 * A scripted mail server for the cases the fake host does not play: a 587
 * server without STARTTLS, one offering only AUTH LOGIN, one that never
 * answers. Each line the client writes is handed to `reply`, whose answer
 * lines are sent back; everything written is kept, to prove what crossed
 * the wire. Fake values only; nothing leaves the process.
 */
import type { TcpConnect, TcpSocket } from "../../contract/types.ts";

export interface ScriptedServer {
  readonly connect: TcpConnect;
  /** Every line the client wrote, in order. */
  readonly written: string[];
  /** How each connection was asked for. */
  readonly transports: string[];
}

export function scriptedServer(
  greeting: string | null,
  reply: (line: string) => readonly string[],
): ScriptedServer {
  const written: string[] = [];
  const transports: string[] = [];
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const socket = (greets: boolean): TcpSocket => {
    let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
    let pending = "";
    const send = (lines: readonly string[]) => {
      for (const line of lines) controller?.enqueue(encoder.encode(`${line}\r\n`));
    };
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
        if (greets && greeting !== null) send([greeting]);
      },
    });
    const writable = new WritableStream<Uint8Array>({
      write(chunk: Uint8Array) {
        pending += decoder.decode(chunk);
        for (let end = pending.indexOf("\r\n"); end >= 0; end = pending.indexOf("\r\n")) {
          const line = pending.slice(0, end);
          pending = pending.slice(end + 2);
          written.push(line);
          send(reply(line));
        }
      },
    });
    return {
      readable,
      writable,
      opened: Promise.resolve({}),
      closed: Promise.resolve(),
      close: () => Promise.resolve(),
      // After STARTTLS the server says nothing until the client speaks (RFC 3207).
      startTls: () => socket(false),
    };
  };

  return {
    connect: (_address, options) => {
      transports.push(options.secureTransport);
      return socket(true);
    },
    written,
    transports,
  };
}
