/**
 * One TCP connection to a mail server, over Workers' `connect()` (D-025):
 * opened with TLS from the first byte (465, 993) or upgraded with STARTTLS
 * (587); the socket type cannot ask for plaintext (AC-F020-1). It hands out
 * CRLF lines and counted bytes (IMAP literals), and gives up on a server
 * that does not connect or answer within MAIL_SERVER_TIMEOUT_SECONDS. Every
 * failure to reach or hear the server is `mail.unavailable`; nothing written
 * to the wire ever appears in an error.
 */
import { MAIL_SERVER_TIMEOUT_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../contract/errors.ts";
import type { MailServerAddress, TcpConnect, TcpSocket } from "../contract/types.ts";

const MS_PER_SECOND = 1000;
const CR = 13;
const LF = 10;

export interface ConnectionOptions {
  /** How long to wait for the server; MAIL_SERVER_TIMEOUT_SECONDS unless a test says otherwise. */
  readonly timeoutMs?: number;
}

function unavailable(reason: string, cause?: unknown): AppError {
  return new AppError(MAIL_ERRORS.unavailable, { details: { reason }, cause });
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class MailConnection {
  #socket: TcpSocket;
  #reader: ReadableStreamDefaultReader<Uint8Array>;
  #writer: WritableStreamDefaultWriter<Uint8Array>;
  #buffer = new Uint8Array(0);
  readonly #timeoutMs: number;
  #closed = false;

  private constructor(socket: TcpSocket, timeoutMs: number) {
    this.#socket = socket;
    this.#reader = socket.readable.getReader();
    this.#writer = socket.writable.getWriter();
    this.#timeoutMs = timeoutMs;
  }

  /** Opens the server's port encrypted (`tls`), or ready for STARTTLS (`starttls`). */
  static async open(
    connect: TcpConnect,
    server: MailServerAddress,
    options: ConnectionOptions = {},
  ): Promise<MailConnection> {
    const timeoutMs = options.timeoutMs ?? MAIL_SERVER_TIMEOUT_SECONDS * MS_PER_SECOND;
    let socket: TcpSocket;
    try {
      socket = connect(
        { hostname: server.host, port: server.port },
        { secureTransport: server.security === "tls" ? "on" : "starttls", allowHalfOpen: false },
      );
    } catch (error) {
      throw unavailable("connect_failed", error);
    }
    const connection = new MailConnection(socket, timeoutMs);
    try {
      await connection.#timed(socket.opened);
    } catch (error) {
      await connection.close();
      throw error instanceof AppError ? error : unavailable("connect_failed", error);
    }
    return connection;
  }

  /** Races `promise` against the timeout; a late server is `mail.unavailable`. */
  async #timed<T>(promise: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(unavailable("timeout"));
      }, this.#timeoutMs);
    });
    try {
      return await Promise.race([promise, timeout]);
    } catch (error) {
      if (error instanceof AppError) await this.close();
      throw error;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async #fill(): Promise<void> {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await this.#timed(this.#reader.read());
    } catch (error) {
      throw error instanceof AppError ? error : unavailable("read_failed", error);
    }
    if (chunk.done) throw unavailable("connection_closed");
    const next = new Uint8Array(this.#buffer.length + chunk.value.length);
    next.set(this.#buffer);
    next.set(chunk.value, this.#buffer.length);
    this.#buffer = next;
  }

  /** The next line, without its CRLF. */
  async readLine(): Promise<string> {
    for (;;) {
      for (let i = 0; i + 1 < this.#buffer.length; i += 1)
        if (this.#buffer[i] === CR && this.#buffer[i + 1] === LF) {
          const line = decoder.decode(this.#buffer.subarray(0, i));
          this.#buffer = this.#buffer.slice(i + 2);
          return line;
        }
      await this.#fill();
    }
  }

  /** The next `count` bytes exactly. */
  async readBytes(count: number): Promise<Uint8Array> {
    while (this.#buffer.length < count) await this.#fill();
    const bytes = this.#buffer.slice(0, count);
    this.#buffer = this.#buffer.slice(count);
    return bytes;
  }

  async write(data: string | Uint8Array): Promise<void> {
    try {
      await this.#timed(this.#writer.write(typeof data === "string" ? encoder.encode(data) : data));
    } catch (error) {
      throw error instanceof AppError ? error : unavailable("write_failed", error);
    }
  }

  /** Upgrades a `starttls` connection after the server agreed (SMTP 220). */
  async startTls(): Promise<void> {
    this.#reader.releaseLock();
    this.#writer.releaseLock();
    try {
      this.#socket = this.#socket.startTls();
    } catch (error) {
      await this.close();
      throw new AppError(MAIL_ERRORS.insecureTransport, { cause: error });
    }
    this.#reader = this.#socket.readable.getReader();
    this.#writer = this.#socket.writable.getWriter();
    this.#buffer = new Uint8Array(0);
    await this.#timed(this.#socket.opened);
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    try {
      await this.#socket.close();
    } catch {
      // Closing a socket the server already dropped: there is nothing left to free.
    }
  }
}
