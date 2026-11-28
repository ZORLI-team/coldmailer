/**
 * Writing one angle (AC-F040-1 to AC-F040-3): the model answers through the
 * model runner (task `drafting`, CL-AI-01), the code checks read the answer,
 * and an answer that fails is written once more (ANGLE_MAX_REGENERATIONS)
 * with the problems named; what the last try gives is the outcome. An empty
 * data slot is not the model's to fix, so it is not regenerated. A
 * permanent model failure (invalid output twice, spend cap, no model or
 * key) ends the writing; a retryable one is thrown for the Workflow.
 */
import { ANGLE_MAX_REGENERATIONS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MODEL_ERRORS } from "@ce/core/models";
import type { ModelCall, ModelRunner } from "../models/index.ts";
import { checkAngle, type AngleReading } from "./check/checker.ts";
import type { AngleContext } from "./context.ts";
import type { AngleFlagReason } from "./events.ts";
import { ANGLE_PROMPT_VERSION, ANGLE_SYSTEM, angleUserMessage } from "./prompts/angle-v2.ts";
import { angleAnswerSchema, type AngleAnswer } from "./schema.ts";

export type AngleCall = Omit<ModelCall, "task" | "promptVersion">;

export interface AngleAttempt {
  /** 1 for the first try, 2 for the regeneration. */
  readonly attempt: number;
  readonly answer: AngleAnswer;
  readonly reading: AngleReading;
  readonly provider: string;
  readonly model: string;
}

export interface AngleWriting {
  /** Every try that produced an answer, in order. */
  readonly attempts: readonly AngleAttempt[];
  /** Set when no model could answer the last try. */
  readonly failure: Exclude<AngleFlagReason, "check_failed"> | null;
}

function failureOf(error: unknown): Exclude<AngleFlagReason, "check_failed"> {
  if (!isAppError(error) || error.kind !== "permanent") throw error;
  if (error.code === MODEL_ERRORS.invalidOutput.code) return "invalid_output";
  if (error.code === MODEL_ERRORS.spendCapReached.code) return "spend_cap";
  return "no_model";
}

function retryOf(previous: AngleAttempt | undefined) {
  if (previous === undefined) return null;
  const { email, slots, failures } = previous.reading;
  return {
    email: email === null ? Object.values(slots).join("\n\n") : `${email.subject}\n\n${email.text}`,
    problems: failures.map((failure) => `${failure.check}: ${failure.detail}`),
  };
}

/** Writes and checks an angle, regenerating once after a failed check. */
export async function writeAngle(
  runner: ModelRunner,
  call: AngleCall,
  context: AngleContext,
): Promise<AngleWriting> {
  const attempts: AngleAttempt[] = [];
  for (let attempt = 1; attempt <= 1 + ANGLE_MAX_REGENERATIONS; attempt += 1) {
    const answered = await runner
      .structured(
        { ...call, task: "drafting", promptVersion: ANGLE_PROMPT_VERSION },
        {
          messages: [
            { role: "system", content: ANGLE_SYSTEM },
            { role: "user", content: angleUserMessage(context, retryOf(attempts.at(-1))) },
          ],
          schemaName: "first_email_angle",
          schema: angleAnswerSchema,
        },
      )
      .catch((error: unknown) => ({ failed: failureOf(error) }));
    if ("failed" in answered) return { attempts, failure: answered.failed };
    const reading = checkAngle(answered.value, context);
    attempts.push({
      attempt,
      answer: answered.value,
      reading,
      provider: answered.provider,
      model: answered.model,
    });
    const { failures } = reading;
    if (failures.length === 0 || failures.some((failure) => failure.check === "data_missing"))
      break;
  }
  return { attempts, failure: null };
}
