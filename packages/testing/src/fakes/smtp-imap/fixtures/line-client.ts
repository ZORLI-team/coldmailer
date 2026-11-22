/** A bare line-oriented client over a fake socket, for the fake servers' own tests. */
import type { FakeSocket } from "../socket.ts";

export interface LineClient {
  /** The next line the server sent, without CRLF; null once the connection closed. */
  line(): Promise<string | null>;
  /** Lines up to and including the first that starts with `prefix`. */
  until(prefix: string): Promise<string[]>;
  /** Exactly `count` bytes (a literal), as text. */
  bytes(count: number): Promise<string>;
  write(text: string): Promise<void>;
  /** Upgrades with STARTTLS and keeps reading from the new socket. */
  startTls(): void;
  readonly socket: () => FakeSocket;
}

export function lineClient(initial: FakeSocket): LineClient {
  let socket = initial;
  let reader = socket.readable.getReader();
  let writer = socket.writable.getWriter();
  let buffer = "";
  let done = false;
  const decoder = new TextDecoder();

  const fill = async (): Promise<boolean> => {
    if (done) return false;
    try {
      const chunk = await reader.read();
      if (chunk.done) {
        done = true;
        return false;
      }
      buffer += decoder.decode(chunk.value);
      return true;
    } catch {
      done = true;
      return false;
    }
  };

  const client: LineClient = {
    async line() {
      while (!buffer.includes("\r\n")) if (!(await fill())) return null;
      const end = buffer.indexOf("\r\n");
      const text = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      return text;
    },
    async until(prefix) {
      const lines: string[] = [];
      for (;;) {
        const next = await client.line();
        if (next === null) return lines;
        lines.push(next);
        if (next.startsWith(prefix)) return lines;
      }
    },
    async bytes(count) {
      while (new TextEncoder().encode(buffer).length < count) if (!(await fill())) break;
      const text = buffer.slice(0, count);
      buffer = buffer.slice(count);
      return text;
    },
    write: (text) => writer.write(new TextEncoder().encode(text)),
    startTls() {
      reader.releaseLock();
      writer.releaseLock();
      socket = socket.startTls();
      reader = socket.readable.getReader();
      writer = socket.writable.getWriter();
      done = false;
    },
    socket: () => socket,
  };
  return client;
}
