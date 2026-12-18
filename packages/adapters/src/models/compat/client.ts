/**
 * An OpenAI-compatible chat completions and embeddings client, the shape AI
 * Gateway's compat endpoint speaks for every provider. Answers are parsed
 * with zod; 401, 403 and other 4xx answers are `model.refused`, 429, 5xx,
 * timeouts and unreadable answers `model.unavailable` (retryable).
 */
import { AppError } from "@ce/core/errors";
import type {
  ChatInput,
  EmbedInput,
  ModelProvider,
  ModelTokens,
  StructuredInput,
} from "@ce/core/models";
import { MODEL_ERRORS } from "@ce/core/models";
import { z } from "zod";
import { MODEL_CALL_TIMEOUT_MS, type ModelFetch } from "../context.ts";
import { readJsonAnswer } from "./json.ts";

const tokenCount = z.number().int().nonnegative().optional();
const usageSchema = z.object({ prompt_tokens: tokenCount, completion_tokens: tokenCount });

const chatAnswer = z.object({
  model: z.string().optional(),
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable().optional() }) }))
    .min(1),
  usage: usageSchema.optional(),
});

const embedAnswer = z.object({
  model: z.string().optional(),
  data: z.array(z.object({ index: z.number().int(), embedding: z.array(z.number()) })),
  usage: usageSchema.optional(),
});

const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR = 500;

export interface CompatOptions {
  /** The provider's id, for the answers. */
  readonly provider: string;
  /** The endpoint below which `/chat/completions` and `/embeddings` live. */
  readonly url: string;
  /** The model as the endpoint expects it (on AI Gateway, `<provider>/<model>`). */
  readonly requestModel: string;
  /** The model as the profile names it. */
  readonly model: string;
  readonly key: string | null;
  readonly fetch: ModelFetch;
  /** Whether the provider embeds text. */
  readonly embeds: boolean;
}

export function tokensOf(usage: z.output<typeof usageSchema> | undefined): ModelTokens {
  return { input: usage?.prompt_tokens ?? 0, output: usage?.completion_tokens ?? 0 };
}

function chatBody(model: string, input: ChatInput): Record<string, unknown> {
  return {
    model,
    messages: input.messages.map((message) => ({ role: message.role, content: message.content })),
    ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
    ...(input.maxTokens === undefined ? {} : { max_tokens: input.maxTokens }),
  };
}

export function compatProvider(options: CompatOptions): ModelProvider {
  async function post<Schema extends z.ZodType>(
    path: string,
    body: unknown,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    let response: Response;
    try {
      response = await options.fetch(`${options.url}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(options.key === null ? {} : { authorization: `Bearer ${options.key}` }),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(MODEL_CALL_TIMEOUT_MS),
      });
    } catch (error) {
      throw new AppError(MODEL_ERRORS.unavailable, { cause: error });
    }
    const status = response.status;
    if (status === HTTP_TOO_MANY_REQUESTS || status >= HTTP_SERVER_ERROR)
      throw new AppError(MODEL_ERRORS.unavailable, { details: { status } });
    if (!response.ok) throw new AppError(MODEL_ERRORS.refused, { details: { status } });
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new AppError(MODEL_ERRORS.unavailable, { details: { status } });
    return parsed.data;
  }

  async function chat(input: ChatInput, extra: Record<string, unknown> = {}) {
    const answer = await post(
      "/chat/completions",
      { ...chatBody(options.requestModel, input), ...extra },
      chatAnswer,
    );
    return {
      text: answer.choices[0]?.message.content ?? "",
      tokens: tokensOf(answer.usage),
      model: options.model,
    };
  }

  async function embed(input: EmbedInput) {
    const answer = await post(
      "/embeddings",
      { model: options.requestModel, input: [...input.texts] },
      embedAnswer,
    );
    const vectors = [...answer.data]
      .sort((left, right) => left.index - right.index)
      .map((item) => item.embedding);
    if (vectors.length !== input.texts.length) throw new AppError(MODEL_ERRORS.unavailable);
    return { vectors, tokens: tokensOf(answer.usage), model: options.model };
  }

  return {
    provider: options.provider,
    model: options.model,
    chat: (input) => chat(input),
    async structured(input: StructuredInput) {
      const answer = await chat(input, {
        response_format: {
          type: "json_schema",
          json_schema: { name: input.schemaName, schema: input.schema, strict: true },
        },
      });
      return {
        value: readJsonAnswer(answer.text, answer.tokens),
        tokens: answer.tokens,
        model: answer.model,
      };
    },
    ...(options.embeds ? { embed } : {}),
  };
}
