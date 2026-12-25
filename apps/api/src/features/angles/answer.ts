/**
 * A first email's texts as they were written (AC-F040-1): the use case and
 * the pain hypothesis, the text of each AI slot, and every claim the email
 * makes, about the prospect or about the product, with the labels it cites
 * and the exact words it rests on. The checker reads it against the context
 * (AC-F040-2, AC-F040-3).
 */
import type { FirstEmailReason } from "@ce/core/tasks";
import type { AngleReading } from "./check/checker.ts";

export interface AngleAnswerClaim {
  readonly text: string;
  readonly about: "prospect" | "product";
  readonly sources: readonly { readonly label: string; readonly quote: string }[];
}

export interface AngleAnswer {
  readonly use_case: string;
  readonly pain: string;
  readonly slots: readonly { readonly name: string; readonly text: string }[];
  readonly claims: readonly AngleAnswerClaim[];
  /** Why to write now, and what speaks against it (CR-188). */
  readonly whyNow?: FirstEmailReason | null;
  readonly doubt?: string | null;
}

/** An answer that was read against its context, with who wrote it and how. */
export interface WrittenAnswer {
  readonly answer: AngleAnswer;
  readonly reading: AngleReading;
  /** `agent`: it was done as a task. */
  readonly provider: string;
  /** The agent's name, or `person`. */
  readonly model: string;
  readonly promptVersion: string;
}
