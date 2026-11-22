/**
 * One drafting run (AC-F029-2, AC-F029-3): the model writes a draft from
 * the context through the model runner (task `drafting`, CL-AI-01), the
 * code checks read it, and a draft that fails is written once more
 * (DRAFT_MAX_REGENERATIONS) with the problems named; what the last try
 * gives is the outcome. A permanent model failure (invalid output twice,
 * spend cap, no model or key) ends the run; a retryable one is thrown so
 * the event is tried again.
 */
import { DRAFT_MAX_REGENERATIONS } from "@ce/core/constants";
import { isAppError } from "@ce/core/errors";
import { MODEL_ERRORS } from "@ce/core/models";
import type { ModelCall, ModelRunner } from "../models/index.ts";
import { checkDraft, type CheckFailure } from "./check/checker.ts";
import type { DraftingContext } from "./context/layers.ts";
import type { DraftInputReason } from "./events.ts";
import { DRAFT_PROMPT_VERSION, DRAFT_SYSTEM, draftUserMessage } from "./prompts/draft-v1.ts";
import { draftAnswerSchema, type DraftAnswer } from "./schema.ts";

export type DraftCall = Omit<ModelCall, "task" | "promptVersion">;

export interface Attempt {
  /** 1 for the first try, 2 for the regeneration. */
  readonly attempt: number;
  readonly answer: DraftAnswer;
  readonly failures: readonly CheckFailure[];
  readonly provider: string;
  readonly model: string;
}

export interface Generation {
  /** Every try that produced an answer, in order. */
  readonly attempts: readonly Attempt[];
  /** Set when no model could answer the last try. */
  readonly failure: Exclude<DraftInputReason, "check_failed"> | null;
}

export interface GenerateOptions {
  readonly rewrite?: { readonly instruction: string; readonly body: string } | null | undefined;
}

function failureOf(error: unknown): Exclude<DraftInputReason, "check_failed"> {
  if (!isAppError(error) || error.kind !== "permanent") throw error;
  if (error.code === MODEL_ERRORS.invalidOutput.code) return "invalid_output";
  if (error.code === MODEL_ERRORS.spendCapReached.code) return "spend_cap";
  return "no_model";
}

/** The problems of a failed try, as the regeneration prompt names them. */
export function problemsOf(failures: readonly CheckFailure[]): string[] {
  return failures.map((failure) => `${failure.check}: ${failure.detail}`);
}

async function ask(
  runner: ModelRunner,
  call: DraftCall,
  context: DraftingContext,
  options: GenerateOptions,
  previous: Attempt | undefined,
) {
  return await runner.structured(
    { ...call, task: "drafting", promptVersion: DRAFT_PROMPT_VERSION },
    {
      messages: [
        { role: "system", content: DRAFT_SYSTEM },
        {
          role: "user",
          content: draftUserMessage({
            context,
            rewrite: options.rewrite,
            retry:
              previous === undefined
                ? null
                : { body: previous.answer.body, problems: problemsOf(previous.failures) },
          }),
        },
      ],
      schemaName: "reply_draft",
      schema: draftAnswerSchema,
    },
  );
}

/** Writes and checks a draft, regenerating once after a failed check. */
export async function generateDraft(
  runner: ModelRunner,
  call: DraftCall,
  context: DraftingContext,
  options: GenerateOptions = {},
): Promise<Generation> {
  const attempts: Attempt[] = [];
  for (let attempt = 1; attempt <= 1 + DRAFT_MAX_REGENERATIONS; attempt += 1) {
    const answered = await ask(runner, call, context, options, attempts.at(-1)).catch(
      (error: unknown) => ({ failed: failureOf(error) }),
    );
    if ("failed" in answered) return { attempts, failure: answered.failed };
    const failures = checkDraft(answered.value, context);
    attempts.push({
      attempt,
      answer: answered.value,
      failures,
      provider: answered.provider,
      model: answered.model,
    });
    if (failures.length === 0) break;
  }
  return { attempts, failure: null };
}
