/**
 * Workers AI through the Worker's `AI` binding: no key, billed to the
 * Cloudflare account, and logged by AI Gateway when the instance names one
 * (the binding's `gateway` option). Answers are parsed with zod; a binding
 * that throws is `model.unavailable` (retryable).
 */
import { AppError } from "@ce/core/errors";
import type { ChatInput, ModelProvider, StructuredInput } from "@ce/core/models";
import { MODEL_ERRORS } from "@ce/core/models";
import { z } from "zod";
import { tokensOf } from "../compat/client.ts";
import { readJsonAnswer } from "../compat/json.ts";
import type { AiGateway, WorkersAiBinding } from "../context.ts";

const tokenCount = z.number().int().nonnegative().optional();
const usage = z.object({ prompt_tokens: tokenCount, completion_tokens: tokenCount }).optional();

const textAnswer = z.object({
  response: z.union([z.string(), z.record(z.string(), z.unknown()), z.null()]).optional(),
  usage,
});
const embedAnswer = z.object({ data: z.array(z.array(z.number())), usage });

export interface BindingOptions {
  readonly binding: WorkersAiBinding;
  readonly model: string;
  readonly gateway: AiGateway | null;
}

export function bindingProvider(options: BindingOptions): ModelProvider {
  const runOptions = options.gateway === null ? {} : { gateway: { id: options.gateway.gatewayId } };

  async function run<Schema extends z.ZodType>(
    inputs: Record<string, unknown>,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    let answer: unknown;
    try {
      answer = await options.binding.run(options.model, inputs, runOptions);
    } catch (error) {
      throw new AppError(MODEL_ERRORS.unavailable, { cause: error });
    }
    const parsed = schema.safeParse(answer);
    if (!parsed.success) throw new AppError(MODEL_ERRORS.unavailable);
    return parsed.data;
  }

  function chatInputs(input: ChatInput): Record<string, unknown> {
    return {
      messages: input.messages.map((message) => ({ role: message.role, content: message.content })),
      ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
      ...(input.maxTokens === undefined ? {} : { max_tokens: input.maxTokens }),
    };
  }

  return {
    provider: "workers-ai",
    model: options.model,
    async chat(input) {
      const answer = await run(chatInputs(input), textAnswer);
      const text =
        typeof answer.response === "string"
          ? answer.response
          : JSON.stringify(answer.response ?? "");
      return { text, tokens: tokensOf(answer.usage), model: options.model };
    },
    async structured(input: StructuredInput) {
      const answer = await run(
        {
          ...chatInputs(input),
          response_format: { type: "json_schema", json_schema: input.schema },
        },
        textAnswer,
      );
      const tokens = tokensOf(answer.usage);
      const value =
        typeof answer.response === "string"
          ? readJsonAnswer(answer.response, tokens)
          : (answer.response ?? readJsonAnswer("", tokens));
      return { value, tokens, model: options.model };
    },
    async embed(input) {
      const answer = await run({ text: [...input.texts] }, embedAnswer);
      if (answer.data.length !== input.texts.length) throw new AppError(MODEL_ERRORS.unavailable);
      return { vectors: answer.data, tokens: tokensOf(answer.usage), model: options.model };
    },
  };
}
