import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import type { Clock } from "../clock/index.ts";
import { systemClock, unixSeconds } from "../clock/index.ts";
import { fakeEmbedding } from "./embeddings.ts";

const chatMessage = z.object({
  role: z.string(),
  content: z.union([z.string(), z.array(z.unknown()), z.null()]),
});

const chatBody = z.object({
  model: z.string().min(1),
  messages: z.array(chatMessage).min(1),
  response_format: z.unknown().optional(),
  temperature: z.number().optional(),
  max_tokens: z.number().optional(),
});

const embeddingsBody = z.object({
  model: z.string().min(1),
  input: z.union([z.string(), z.array(z.string())]),
});

export type ChatRequest = z.infer<typeof chatBody>;

/** A scripted answer. `match` picks the requests it answers; the first match wins and is used once unless `times` says otherwise. */
export interface ScriptedReply {
  match?: string | RegExp | ((request: ChatRequest) => boolean);
  /** Text, or an object sent back as JSON text (for structured output). */
  content: string | Record<string, unknown>;
  /** Answer with this HTTP status and an error body instead (429, 500...). */
  status?: number;
  times?: number;
}

export interface RecordedModelCall {
  kind: "chat" | "embeddings";
  model: string;
  /** The last user message, or the embedded text. */
  prompt: string;
  body: unknown;
}

export interface FakeModelServer {
  app: Hono;
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Queues a scripted reply. */
  reply(reply: ScriptedReply): void;
  calls: RecordedModelCall[];
  reset(): void;
}

export interface FakeModelOptions {
  clock?: Clock;
  /** Embedding length; Workers AI's bge-base answers 768. */
  dimensions?: number;
  /** What an unscripted chat answers. */
  defaultContent?: string;
}

const DEFAULT_DIMENSIONS = 768;

/**
 * An OpenAI-compatible model server (the shape AI Gateway's compat endpoint
 * and most providers speak): chat completions and embeddings, scripted per
 * test, recording every call. Deterministic: same input, same answer.
 */
export function createFakeModelServer(options: FakeModelOptions = {}): FakeModelServer {
  const clock = options.clock ?? systemClock;
  const dimensions = options.dimensions ?? DEFAULT_DIMENSIONS;
  const defaultContent = options.defaultContent ?? "Fake model reply.";
  const script: (ScriptedReply & { left: number })[] = [];
  const calls: RecordedModelCall[] = [];
  let completions = 0;

  const app = new Hono();
  app.get("/health", (c) => c.json({ ok: true, fake: "models" }));

  for (const path of ["/v1/chat/completions", "/compat/chat/completions"]) {
    app.post(path, async (c) => {
      const parsed = chatBody.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: { message: "Invalid request" } }, 400);
      const request = parsed.data;
      const prompt = lastUserText(request);
      calls.push({ kind: "chat", model: request.model, prompt, body: request });
      const scripted = script.find((entry) => entry.left > 0 && matches(entry, request, prompt));
      if (scripted) scripted.left -= 1;
      if (scripted?.status !== undefined) {
        const status = scripted.status as ContentfulStatusCode;
        return c.json({ error: { message: `Scripted failure ${status}` } }, status);
      }
      const content = scripted
        ? typeof scripted.content === "string"
          ? scripted.content
          : JSON.stringify(scripted.content)
        : defaultContent;
      completions += 1;
      const promptTokens = countTokens(request.messages.map((m) => textOf(m.content)).join(" "));
      const completionTokens = countTokens(content);
      return c.json({
        id: `chatcmpl-fake-${completions}`,
        object: "chat.completion",
        created: unixSeconds(clock),
        model: request.model,
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: {
          prompt_tokens: promptTokens,
          completion_tokens: completionTokens,
          total_tokens: promptTokens + completionTokens,
        },
      });
    });
  }

  for (const path of ["/v1/embeddings", "/compat/embeddings"]) {
    app.post(path, async (c) => {
      const parsed = embeddingsBody.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: { message: "Invalid request" } }, 400);
      const inputs =
        typeof parsed.data.input === "string" ? [parsed.data.input] : parsed.data.input;
      for (const text of inputs) {
        calls.push({
          kind: "embeddings",
          model: parsed.data.model,
          prompt: text,
          body: parsed.data,
        });
      }
      const tokens = inputs.reduce((sum, text) => sum + countTokens(text), 0);
      return c.json({
        object: "list",
        model: parsed.data.model,
        data: inputs.map((text, index) => ({
          object: "embedding",
          index,
          embedding: fakeEmbedding(text, dimensions),
        })),
        usage: { prompt_tokens: tokens, total_tokens: tokens },
      });
    });
  }

  return {
    app,
    fetch: (input, init) => Promise.resolve(app.fetch(new Request(input, init))),
    reply(reply) {
      script.push({ ...reply, left: reply.times ?? 1 });
    },
    calls,
    reset() {
      script.length = 0;
      calls.length = 0;
    },
  };
}

function matches(entry: ScriptedReply, request: ChatRequest, prompt: string): boolean {
  const { match } = entry;
  if (match === undefined) return true;
  if (typeof match === "string") return prompt.includes(match);
  if (match instanceof RegExp) return match.test(prompt);
  return match(request);
}

function lastUserText(request: ChatRequest): string {
  const user = request.messages.filter((message) => message.role === "user").at(-1);
  return user ? textOf(user.content) : "";
}

function textOf(content: ChatRequest["messages"][number]["content"]): string {
  if (typeof content === "string") return content;
  if (content === null) return "";
  return content
    .map((part) =>
      typeof part === "object" && part !== null && "text" in part && typeof part.text === "string"
        ? part.text
        : "",
    )
    .join(" ");
}

/** A rough, stable token count: words and punctuation marks. */
function countTokens(text: string): number {
  return text.match(/\w+|[^\s\w]/g)?.length ?? 0;
}
export * from "./transports.ts";
