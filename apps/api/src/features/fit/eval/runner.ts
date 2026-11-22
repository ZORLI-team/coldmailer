/**
 * A model runner over one provider, for evaluations (CL-AI-05): the same
 * `ModelRunner` the features call, with the model runner's own validation
 * (the caller's zod schema; an invalid answer is asked again
 * MODEL_INVALID_OUTPUT_RETRIES times, then `model.invalid_output`), but no
 * workspace: no profile resolution, spend cap or usage rows. `pnpm verify`
 * runs it on a stand-in binding; `pnpm eval:real` on staging's Workers AI.
 * Never used by the Worker.
 */
import { MODEL_INVALID_OUTPUT_RETRIES } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { MODEL_ERRORS, type ModelProvider, type ModelTokens } from "@ce/core/models";
import { z } from "zod";
import type { ModelRunner } from "../../models/index.ts";

export interface RunnerTally {
  calls: number;
  invalid: number;
  tokens: ModelTokens;
}

export interface ProviderRunner extends ModelRunner {
  readonly tally: RunnerTally;
}

export function providerRunner(provider: ModelProvider): ProviderRunner {
  const tally: RunnerTally = { calls: 0, invalid: 0, tokens: { input: 0, output: 0 } };
  const count = (tokens: ModelTokens) => {
    tally.calls += 1;
    tally.tokens = {
      input: tally.tokens.input + tokens.input,
      output: tally.tokens.output + tokens.output,
    };
  };
  return {
    tally,
    async chat(_call, input) {
      const answer = await provider.chat(input);
      count(answer.tokens);
      return { ...answer, provider: provider.provider };
    },
    async structured(_call, input) {
      const { schema, schemaName, ...chat } = input;
      const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
      for (let attempt = 0; ; attempt += 1) {
        try {
          const answer = await provider.structured({ ...chat, schemaName, schema: jsonSchema });
          count(answer.tokens);
          const parsed = schema.safeParse(answer.value);
          if (parsed.success) return { ...answer, value: parsed.data, provider: provider.provider };
          throw new AppError(MODEL_ERRORS.invalidOutput, {
            details: { reason: "schema", issues: parsed.error.issues.length },
          });
        } catch (error) {
          const invalid =
            error instanceof AppError && error.code === MODEL_ERRORS.invalidOutput.code;
          if (!invalid) throw error;
          tally.invalid += 1;
          if (attempt >= MODEL_INVALID_OUTPUT_RETRIES) throw error;
        }
      }
    },
    embed() {
      return Promise.reject(new AppError(MODEL_ERRORS.noProfile, { details: { task: "embed" } }));
    },
  };
}
