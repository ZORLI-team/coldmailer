/**
 * How much of a mail server's answer the adapter reads (T-086, CR-100): a
 * whole SMTP reply (SMTP_REPLY_MAX_BYTES), and of one IMAP command's
 * answer each line (IMAP_LINE_MAX_BYTES), each literal
 * (IMAP_LITERAL_MAX_BYTES) and everything together (IMAP_ANSWER_MAX_BYTES),
 * so a broken or hostile server cannot fill the Worker's memory. An answer
 * past its cap stops the read and closes the connection as
 * `mail.answer_too_large`, retried like `mail.bad_response`; the error names
 * the server and the cap, never what the server sent.
 */
import {
  IMAP_ANSWER_MAX_BYTES,
  IMAP_LINE_MAX_BYTES,
  IMAP_LITERAL_MAX_BYTES,
  SMTP_REPLY_MAX_BYTES,
} from "@ce/core/constants";
import { AppError, defineErrorCode } from "@ce/core/errors";

/** The CRLF that ends each line, counted in the whole answer. */
const CRLF_BYTES = 2;

export const MAIL_ANSWER_ERRORS = Object.freeze({
  tooLarge: defineErrorCode("mail.answer_too_large", {
    kind: "retryable",
    status: 502,
    description:
      "The mail server's answer was larger than the most the adapter reads, so the connection was closed. The call is tried again later.",
  }),
});

/** The error for a server whose answer passed `limitBytes`; it never holds the answer. */
export function answerTooLarge(host: string, limitBytes: number): AppError {
  return new AppError(MAIL_ANSWER_ERRORS.tooLarge, {
    message: `The mail server ${host} sent an answer too large to read (over ${String(limitBytes)} bytes), so the connection was closed.`,
    details: { server: host, limitBytes },
  });
}

/** The caps of one answer, in bytes. */
export interface AnswerLimits {
  /** One line, without its CRLF. */
  readonly lineBytes: number;
  /** One literal. */
  readonly literalBytes: number;
  /** The whole answer: its lines with their CRLFs, and its literals. */
  readonly answerBytes: number;
}

/** An SMTP reply has no literals; its lines together are capped. */
export const SMTP_REPLY_LIMITS: AnswerLimits = Object.freeze({
  lineBytes: SMTP_REPLY_MAX_BYTES,
  literalBytes: 0,
  answerBytes: SMTP_REPLY_MAX_BYTES,
});

export const IMAP_ANSWER_LIMITS: AnswerLimits = Object.freeze({
  lineBytes: IMAP_LINE_MAX_BYTES,
  literalBytes: IMAP_LITERAL_MAX_BYTES,
  answerBytes: IMAP_ANSWER_MAX_BYTES,
});

/** What is left of one answer's caps while it is read; one budget per answer. */
export class AnswerBudget {
  readonly #limits: AnswerLimits;
  #left: number;

  constructor(limits: AnswerLimits) {
    this.#limits = limits;
    this.#left = limits.answerBytes;
  }

  /** The longest the next line may be (its CRLF not counted), and the cap named when it is longer. */
  line(): { maxBytes: number; limitBytes: number } {
    return this.#next(this.#limits.lineBytes, CRLF_BYTES);
  }

  /** The largest the next literal may be, and the cap named when it is larger. */
  literal(): { maxBytes: number; limitBytes: number } {
    return this.#next(this.#limits.literalBytes, 0);
  }

  /** `cap`, or what is left of the whole answer after `trailer` bytes when that is less. */
  #next(cap: number, trailer: number): { maxBytes: number; limitBytes: number } {
    const left = this.#left - trailer;
    return cap <= left
      ? { maxBytes: cap, limitBytes: cap }
      : { maxBytes: Math.max(left, 0), limitBytes: this.#limits.answerBytes };
  }

  /** Counts bytes read. */
  spend(bytes: number): void {
    this.#left -= bytes;
  }
}
