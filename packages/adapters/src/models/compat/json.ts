/**
 * A structured answer read as JSON: the text itself, or the JSON inside a
 * Markdown code fence that some models add. Anything else is
 * `model.invalid_output`; the runner asks again once (CL-AI-03).
 */
import { AppError } from "@ce/core/errors";
import { MODEL_ERRORS, type ModelTokens } from "@ce/core/models";

const FENCED = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

/** `tokens`, what the answer used, go into the error so the call is still costed. */
export function readJsonAnswer(text: string, tokens?: ModelTokens): unknown {
  const trimmed = text.trim();
  const body = FENCED.exec(trimmed)?.[1] ?? trimmed;
  try {
    return JSON.parse(body) as unknown;
  } catch (error) {
    throw new AppError(MODEL_ERRORS.invalidOutput, {
      details: {
        reason: "not_json",
        ...(tokens === undefined ? {} : { inputTokens: tokens.input, outputTokens: tokens.output }),
      },
      cause: error,
    });
  }
}
