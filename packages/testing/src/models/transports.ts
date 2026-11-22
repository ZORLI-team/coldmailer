/**
 * Stand-ins for how the API reaches models, over the fake model server:
 * a Workers AI `AI` binding (`run` asks the fake's chat or embeddings
 * endpoint and answers in Workers AI's shape, recording the options each
 * call passed, such as AI Gateway's), and a `fetch` that answers AI
 * Gateway's compat endpoint (recording each URL and authorization header).
 * No test reaches Cloudflare or a model provider.
 */
import { z } from "zod";
import type { FakeModelServer } from "./index.ts";

/** Where AI Gateway answers; the fake answers only below `/v1/`. */
export const FAKE_GATEWAY_ORIGIN = "https://gateway.ai.cloudflare.com";

const chatAnswer = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }),
});
const embedAnswer = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()) })),
  usage: z.object({ prompt_tokens: z.number() }),
});

export interface FakeBinding {
  readonly options: unknown[];
  run(
    model: string,
    inputs: Readonly<Record<string, unknown>>,
    options?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
}

export function fakeWorkersAiBinding(server: FakeModelServer): FakeBinding {
  const options: unknown[] = [];
  return {
    options,
    async run(model, inputs, runOptions) {
      options.push(runOptions);
      const embed = Array.isArray(inputs.text);
      const response = await server.fetch(
        `http://models.fake/v1/${embed ? "embeddings" : "chat/completions"}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(embed ? { model, input: inputs.text } : { model, ...inputs }),
        },
      );
      if (!response.ok) throw new Error(`Workers AI answered ${response.status}`);
      const body: unknown = await response.json();
      if (embed) {
        const answer = embedAnswer.parse(body);
        return {
          shape: [answer.data.length],
          data: answer.data.map((item) => item.embedding),
          usage: { prompt_tokens: answer.usage.prompt_tokens },
        };
      }
      const answer = chatAnswer.parse(body);
      const text = answer.choices[0]?.message.content ?? "";
      const structured = inputs.response_format !== undefined && text.startsWith("{");
      return {
        response: structured ? (JSON.parse(text) as unknown) : text,
        usage: answer.usage,
      };
    },
  };
}

export interface GatewayFetch {
  readonly fetch: (input: string, init: RequestInit) => Promise<Response>;
  readonly requests: { url: string; authorization: string | null }[];
}

export function fakeGatewayFetch(server: FakeModelServer): GatewayFetch {
  const requests: GatewayFetch["requests"] = [];
  return {
    requests,
    fetch(input, init) {
      const headers = new Headers(init.headers);
      requests.push({ url: input, authorization: headers.get("authorization") });
      if (!input.startsWith(`${FAKE_GATEWAY_ORIGIN}/v1/`))
        return Promise.resolve(new Response("not the gateway", { status: 404 }));
      const path = new URL(input).pathname.split("/").slice(4).join("/");
      return server.fetch(`http://models.fake/${path}`, init);
    },
  };
}
