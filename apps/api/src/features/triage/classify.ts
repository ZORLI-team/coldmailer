/**
 * The classifier call (AC-F027-2) and what it decides (AC-F027-3). The call
 * goes through the model runner only (CL-AI-01), as task `triage` with the
 * prompt's version (CL-AI-02); the answer is validated against
 * `classifierAnswerSchema`, asked again once, then fails (CL-AI-03). A
 * permanent model failure, or an answer below TRIAGE_CONFIDENCE_MIN, leaves
 * the label to a person (Needs a look); a retryable one is thrown so the
 * event is tried again.
 */
import { TRIAGE_CONFIDENCE_MIN } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MODEL_ERRORS } from "@ce/core/models";
import type { TriageDetails } from "@ce/db";
import type { ModelCall, ModelRunner } from "../models/index.ts";
import type { ClassifierIntent, TriageIntent } from "./intents.ts";
import {
  CLASSIFY_PROMPT_VERSION,
  CLASSIFY_SYSTEM,
  classifyUserMessage,
  type ClassifyPromptInput,
} from "./prompts/classify-v1.ts";
import { classifierAnswerSchema, toDetails, type ClassifierAnswer } from "./schema.ts";

export type ReviewReason = "low_confidence" | "invalid_output" | "no_model" | "spend_cap" | "agent";

export type ClassifierCall = Omit<ModelCall, "task" | "promptVersion">;

export type Classification =
  | { readonly kind: "answer"; readonly answer: ClassifierAnswer }
  | { readonly kind: "failed"; readonly reason: Exclude<ReviewReason, "low_confidence" | "agent"> };

/** Asks the classifier; a permanent model failure is answered as `failed`, a retryable one thrown. */
export async function classifyReply(
  runner: ModelRunner,
  call: ClassifierCall,
  input: ClassifyPromptInput,
): Promise<Classification> {
  try {
    const answer = await runner.structured(
      { ...call, task: "triage", promptVersion: CLASSIFY_PROMPT_VERSION },
      {
        messages: [
          { role: "system", content: CLASSIFY_SYSTEM },
          { role: "user", content: classifyUserMessage(input) },
        ],
        schemaName: "triage",
        schema: classifierAnswerSchema,
        temperature: 0,
      },
    );
    return { kind: "answer", answer: answer.value };
  } catch (error) {
    if (!isAppError(error) || error.kind !== "permanent") throw error;
    if (error.code === MODEL_ERRORS.invalidOutput.code)
      return { kind: "failed", reason: "invalid_output" };
    if (error.code === MODEL_ERRORS.spendCapReached.code)
      return { kind: "failed", reason: "spend_cap" };
    return { kind: "failed", reason: "no_model" };
  }
}

export type Decision =
  | {
      readonly status: "completed";
      readonly intent: TriageIntent;
      readonly confidence: number | null;
      readonly source: "rules" | "model";
      readonly summary: string | null;
      readonly details: TriageDetails | null;
    }
  | {
      readonly status: "needs_review";
      readonly reason: ReviewReason;
      readonly intent: ClassifierIntent | null;
      readonly confidence: number | null;
      readonly summary: string | null;
      readonly details: TriageDetails | null;
    };

/** The label a rule gave, with what the rule itself read. */
export function ruled(intent: TriageIntent, details: TriageDetails | null = null): Decision {
  return {
    status: "completed",
    intent,
    confidence: null,
    source: "rules",
    summary: null,
    details,
  };
}

/** A reply an agent is to read (CR-185); `mayStop` says that it may ask to stop. */
export function leftToAgent(mayStop: boolean): Decision {
  return {
    status: "needs_review",
    reason: "agent",
    intent: mayStop ? "unsubscribe" : null,
    confidence: null,
    summary: null,
    details: null,
  };
}

/** A reply the classifier read: labelled at or above TRIAGE_CONFIDENCE_MIN, else Needs a look. */
export function decide(classification: Classification): Decision {
  if (classification.kind === "failed")
    return {
      status: "needs_review",
      reason: classification.reason,
      intent: null,
      confidence: null,
      summary: null,
      details: null,
    };
  const { answer } = classification;
  const read = {
    confidence: answer.confidence,
    summary: answer.summary === "" ? null : answer.summary,
    details: toDetails(answer),
  };
  if (answer.confidence < TRIAGE_CONFIDENCE_MIN)
    return { status: "needs_review", reason: "low_confidence", intent: answer.intent, ...read };
  return { status: "completed", intent: answer.intent, source: "model", ...read };
}

/**
 * An automatic reply the classifier read (AC-F027-1): only `out_of_office`
 * or `auto_reply`, whatever it answered, and never left to a person; a
 * failed call leaves it `auto_reply`.
 */
export function decideAutomatic(classification: Classification): Decision {
  if (classification.kind === "failed") return ruled("auto_reply");
  const { answer } = classification;
  const away = answer.intent === "out_of_office";
  return {
    status: "completed",
    intent: away ? "out_of_office" : "auto_reply",
    confidence: away ? answer.confidence : null,
    source: "rules",
    summary: answer.summary === "" ? null : answer.summary,
    details: away ? toDetails(answer) : null,
  };
}
