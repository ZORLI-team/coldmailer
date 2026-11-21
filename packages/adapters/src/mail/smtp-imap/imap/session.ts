/**
 * A minimal IMAP4rev1 client session (RFC 3501, with UIDPLUS's APPENDUID
 * and SPECIAL-USE's `\Sent`), written for Workers' TCP sockets (D-025): the
 * greeting, LOGIN, tagged commands with literals, and the untagged answers
 * they bring. Over TLS only (port 993). Answers map onto the mail errors: a
 * refused sign-in is `mail.unauthorized`, `[LIMIT]` or `[THROTTLED]`
 * `mail.rate_limited`, a BYE or `[UNAVAILABLE]` `mail.unavailable`, BAD and
 * unreadable answers `mail.bad_response`, any other NO `mail.rejected`.
 * An answer past IMAP_ANSWER_LIMITS closes the connection as
 * `mail.answer_too_large`.
 */
import { AppError } from "@ce/core/errors";
import { MAIL_ERRORS } from "../../contract/errors.ts";
import type { MailServerAddress, TcpConnect } from "../../contract/types.ts";
import { MailConnection, type ConnectionOptions } from "../connection.ts";
import { AnswerBudget, IMAP_ANSWER_LIMITS } from "../limits.ts";
import { isQuotable, LITERAL_MARK, quote, tokenize, type ImapToken } from "./syntax.ts";

/** One part of a command: text as written, or a value sent quoted or as a literal. */
export type CommandPart = string | { readonly value: string | Uint8Array };

export interface TaggedAnswer {
  readonly status: "OK" | "NO" | "BAD";
  /** The response code in brackets, upper case: `APPENDUID 17 4`. */
  readonly code: string | null;
  /** Untagged answers that came before it, as tokens after the `*`. */
  readonly untagged: readonly ImapToken[][];
}

const TAGGED = /^(\S+) (OK|NO|BAD)(?: \[([^\]]*)\])?/i;
const LITERAL_AT_END = /\{(\d+)\+?\}$/;
const RATE_CODES = ["LIMIT", "THROTTLED", "OVERQUOTA"];
const encoder = new TextEncoder();

function badResponse(reason: string): AppError {
  return new AppError(MAIL_ERRORS.badResponse, { details: { reason } });
}

/** The error a NO or BAD answer stands for. */
function failure(answer: TaggedAnswer, during: string): AppError {
  const code = (answer.code ?? "").split(" ")[0] ?? "";
  if (answer.status === "BAD") return badResponse(`${during}_bad`);
  if (RATE_CODES.includes(code))
    return new AppError(MAIL_ERRORS.rateLimited, { details: { during } });
  if (code === "UNAVAILABLE") return new AppError(MAIL_ERRORS.unavailable, { details: { during } });
  if (code === "AUTHENTICATIONFAILED" || code === "AUTHORIZATIONFAILED")
    return new AppError(MAIL_ERRORS.unauthorized, { details: { during } });
  return new AppError(MAIL_ERRORS.rejected, { details: { during, code: code || null } });
}

export class ImapSession {
  readonly #connection: MailConnection;
  #tag = 0;

  private constructor(connection: MailConnection) {
    this.#connection = connection;
  }

  /** Connects over TLS and reads the greeting; a BYE greeting is `mail.unavailable`. */
  static async open(
    connect: TcpConnect,
    server: MailServerAddress,
    options: ConnectionOptions = {},
  ): Promise<ImapSession> {
    if (server.security !== "tls")
      throw new AppError(MAIL_ERRORS.insecureTransport, { details: { server: "imap" } });
    const connection = await MailConnection.open(connect, server, options);
    const session = new ImapSession(connection);
    try {
      const greeting = await connection.readLine(new AnswerBudget(IMAP_ANSWER_LIMITS));
      if (/^\* BYE/i.test(greeting))
        throw new AppError(MAIL_ERRORS.unavailable, { details: { reason: "greeting_bye" } });
      if (!/^\* (OK|PREAUTH)/i.test(greeting)) throw badResponse("greeting");
    } catch (error) {
      await connection.close();
      throw error;
    }
    return session;
  }

  /** Signs in with LOGIN; a refusal is `mail.unauthorized`. */
  async login(username: string, password: string): Promise<void> {
    const answer = await this.command(["LOGIN ", { value: username }, " ", { value: password }]);
    if (answer.status === "OK") return;
    if (answer.status === "BAD") throw failure(answer, "login");
    const code = (answer.code ?? "").split(" ")[0] ?? "";
    if (code === "UNAVAILABLE" || RATE_CODES.includes(code)) throw failure(answer, "login");
    throw new AppError(MAIL_ERRORS.unauthorized, { details: { during: "login" } });
  }

  /** Runs a command and answers its tagged status; the caller decides what NO means. */
  async command(parts: readonly CommandPart[]): Promise<TaggedAnswer> {
    this.#tag += 1;
    const tag = `c${String(this.#tag)}`;
    let text = `${tag} `;
    for (const part of parts) {
      if (typeof part === "string") {
        text += part;
        continue;
      }
      const { value } = part;
      if (typeof value === "string" && isQuotable(value)) {
        text += quote(value);
        continue;
      }
      const bytes = typeof value === "string" ? encoder.encode(value) : value;
      await this.#connection.write(`${text}{${String(bytes.length)}}\r\n`);
      await this.#continuation(tag);
      await this.#connection.write(bytes);
      text = "";
    }
    await this.#connection.write(`${text}\r\n`);
    return this.#answer(tag);
  }

  /** Runs a command that must succeed. */
  async expectOk(parts: readonly CommandPart[], during: string): Promise<TaggedAnswer> {
    const answer = await this.command(parts);
    if (answer.status !== "OK") throw failure(answer, during);
    return answer;
  }

  async #continuation(tag: string): Promise<void> {
    const budget = new AnswerBudget(IMAP_ANSWER_LIMITS);
    for (;;) {
      const { line } = await this.#response(budget);
      if (line.startsWith("+")) return;
      if (line.startsWith(`${tag} `)) throw badResponse("literal_refused");
      if (/^\* BYE/i.test(line))
        throw new AppError(MAIL_ERRORS.unavailable, { details: { reason: "bye" } });
    }
  }

  /** One response: a line, with any literals it announces read in full, spent from `budget`. */
  async #response(budget: AnswerBudget): Promise<{ line: string; literals: Uint8Array[] }> {
    const literals: Uint8Array[] = [];
    let line = await this.#connection.readLine(budget);
    for (let match = LITERAL_AT_END.exec(line); match; match = LITERAL_AT_END.exec(line)) {
      literals.push(await this.#connection.readBytes(Number(match[1]), budget));
      const rest = await this.#connection.readLine(budget);
      line = `${line.slice(0, match.index)}${LITERAL_MARK}${String(literals.length - 1)} ${rest}`;
    }
    return { line, literals };
  }

  async #answer(tag: string): Promise<TaggedAnswer> {
    const untagged: ImapToken[][] = [];
    const budget = new AnswerBudget(IMAP_ANSWER_LIMITS);
    for (;;) {
      const { line, literals } = await this.#response(budget);
      if (line.startsWith("* ")) {
        if (/^\* BYE/i.test(line))
          throw new AppError(MAIL_ERRORS.unavailable, { details: { reason: "bye" } });
        untagged.push(tokenize(line.slice(2), literals));
        continue;
      }
      if (line.startsWith("+")) continue;
      const tagged = TAGGED.exec(line);
      if (!tagged || tagged[1] !== tag) {
        if (tagged === null) throw badResponse("unreadable_line");
        continue;
      }
      return {
        status: (tagged[2] ?? "").toUpperCase() as TaggedAnswer["status"],
        code: tagged[3]?.toUpperCase() ?? null,
        untagged,
      };
    }
  }

  /** Says goodbye and closes. The server answers LOGOUT with a BYE, or has already left: both are fine. */
  async logout(): Promise<void> {
    try {
      await this.command(["LOGOUT"]);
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
