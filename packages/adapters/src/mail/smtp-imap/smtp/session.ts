/**
 * A minimal SMTP submission client (RFC 5321, 6409, 4954, 3207) for
 * Workers' TCP sockets (D-025): port 465 is TLS from the first byte, port
 * 587 must offer STARTTLS and is upgraded before anything else is said, so
 * no password or mail ever crosses in plaintext (AC-F020-1). Signs in with
 * AUTH PLAIN, or LOGIN when that is all the server offers. Replies map onto
 * the mail errors: 421 and other 4xx `mail.unavailable`, 450 and 4.7.x
 * `mail.rate_limited`, a refused sign-in `mail.unauthorized`, a refused
 * sender, recipient or message `mail.rejected`. A reply longer than
 * SMTP_REPLY_MAX_BYTES closes the connection as `mail.answer_too_large`.
 */
import { toBase64 } from "@ce/core/base64";
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import { handOver } from "../../contract/submission.ts";
import type { MailServerAddress, TcpConnect } from "../../contract/types.ts";
import { MailConnection, type ConnectionOptions } from "../connection.ts";
import { AnswerBudget, SMTP_REPLY_LIMITS } from "../limits.ts";

/** Reply codes by protocol fact (RFC 5321, 4954). */
const READY = 220;
const CLOSING = 221;
const AUTH_OK = 235;
const OK = 250;
const FORWARDING = 251;
const AUTH_CHALLENGE = 334;
const START_DATA = 354;
const SERVICE_UNAVAILABLE = 421;
const MAILBOX_BUSY = 450;
const FIRST_PERMANENT = 500;
const FIRST_TRANSIENT = 400;

/** Who a message goes to: the people written to, and those copied. */
export interface Recipients {
  readonly to: readonly string[];
  readonly cc: readonly string[];
}

export interface SmtpReply {
  readonly code: number;
  /** The reply's lines without their codes. */
  readonly lines: readonly string[];
}

function badResponse(reason: string): AppError {
  return new AppError(MAIL_ERRORS.badResponse, { details: { reason } });
}

/** The error a reply stands for, at a stage of the conversation. */
function failure(reply: SmtpReply, during: string): AppError {
  const details = { during, reply: reply.code };
  const enhanced = /^(\d)\.(\d{1,3})\./.exec(reply.lines.at(-1) ?? "");
  if (reply.code === SERVICE_UNAVAILABLE) return new AppError(MAIL_ERRORS.unavailable, { details });
  if (reply.code >= FIRST_TRANSIENT && reply.code < FIRST_PERMANENT) {
    const slowDown = reply.code === MAILBOX_BUSY || (enhanced?.[1] === "4" && enhanced[2] === "7");
    return new AppError(slowDown ? MAIL_ERRORS.rateLimited : MAIL_ERRORS.unavailable, { details });
  }
  if (reply.code >= FIRST_PERMANENT && during === "auth")
    return new AppError(MAIL_ERRORS.unauthorized, { details });
  if (reply.code >= FIRST_PERMANENT) return new AppError(MAIL_ERRORS.rejected, { details });
  return badResponse(`${during}_unexpected`);
}

function base64(text: string): string {
  return toBase64(new TextEncoder().encode(text));
}

/** Dot-stuffs a message (RFC 5321 section 4.5.2) and ends it with CRLF.CRLF. */
export function dataBlock(raw: string): string {
  const body = raw.endsWith("\r\n") ? raw : `${raw}\r\n`;
  return `${body.replace(/^\./gm, "..")}.\r\n`;
}

export class SmtpSession {
  readonly #connection: MailConnection;
  #extensions: string[] = [];

  private constructor(connection: MailConnection) {
    this.#connection = connection;
  }

  /** Connects, reads the greeting, says EHLO and, on 587, upgrades with STARTTLS first. */
  static async open(
    connect: TcpConnect,
    server: MailServerAddress,
    clientName: string,
    options: ConnectionOptions = {},
  ): Promise<SmtpSession> {
    const connection = await MailConnection.open(connect, server, options);
    const session = new SmtpSession(connection);
    try {
      await session.#expect([READY], "greeting");
      await session.#hello(clientName);
      if (server.security === "starttls") {
        if (!session.#extensions.includes("STARTTLS"))
          throw new AppError(MAIL_ERRORS.insecureTransport, { details: { server: "smtp" } });
        await session.#expect([READY], "starttls", "STARTTLS");
        await connection.startTls();
        await session.#hello(clientName);
      }
    } catch (error) {
      await connection.close();
      throw error;
    }
    return session;
  }

  async #read(): Promise<SmtpReply> {
    const lines: string[] = [];
    const budget = new AnswerBudget(SMTP_REPLY_LIMITS);
    for (;;) {
      const line = await this.#connection.readLine(budget);
      const match = /^(\d{3})([ -]?)(.*)$/.exec(line);
      if (!match) throw badResponse("unreadable_reply");
      lines.push(match[3] ?? "");
      if (match[2] !== "-") return { code: Number(match[1]), lines };
    }
  }

  async #expect(codes: number[], during: string, command?: string): Promise<SmtpReply> {
    if (command !== undefined) await this.#connection.write(`${command}\r\n`);
    const reply = await this.#read();
    if (!codes.includes(reply.code)) throw failure(reply, during);
    return reply;
  }

  async #hello(clientName: string): Promise<void> {
    const reply = await this.#expect([OK], "ehlo", `EHLO ${clientName}`);
    this.#extensions = reply.lines.slice(1).map((line) => line.toUpperCase());
  }

  /** Signs in; a refusal is `mail.unauthorized`. */
  async authenticate(username: string, password: string): Promise<void> {
    const auth = this.#extensions.find((line) => line.startsWith("AUTH ")) ?? "";
    const mechanisms = auth.split(" ").slice(1);
    if (mechanisms.includes("PLAIN") || !mechanisms.includes("LOGIN")) {
      await this.#expect([AUTH_OK], "auth", `AUTH PLAIN ${base64(`\0${username}\0${password}`)}`);
      return;
    }
    await this.#expect([AUTH_CHALLENGE], "auth", "AUTH LOGIN");
    await this.#expect([AUTH_CHALLENGE], "auth", base64(username));
    await this.#expect([AUTH_OK], "auth", base64(password));
  }

  async #recipient(address: string): Promise<void> {
    await this.#expect([OK, FORWARDING], "rcpt_to", `RCPT TO:<${address}>`);
  }

  /**
   * Submits one message to its recipients. A copied address the server
   * refuses for good is left out, so a colleague who has gone does not stop
   * the reply to the person it answers (CR-220).
   */
  async submit(from: string, recipients: Recipients, raw: string): Promise<void> {
    await this.#expect([OK], "mail_from", `MAIL FROM:<${from}>`);
    for (const address of recipients.to) await this.#recipient(address);
    for (const address of recipients.cc)
      try {
        await this.#recipient(address);
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== MAIL_ERRORS.rejected.code) throw error;
      }
    await this.#expect([START_DATA], "data", "DATA");
    // From here the server may take the message even if its answer is lost.
    await handOver(async () => {
      await this.#connection.write(dataBlock(raw));
      await this.#expect([OK], "data_end");
    });
  }

  /** Says goodbye and closes. A server that hangs up first has already done the same. */
  async quit(): Promise<void> {
    try {
      await this.#expect([CLOSING], "quit", "QUIT");
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
    } finally {
      await this.#connection.close();
    }
  }

  async close(): Promise<void> {
    await this.#connection.close();
  }
}
