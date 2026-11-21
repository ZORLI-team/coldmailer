import { describe, expect, it } from "vitest";
import { FakeClock } from "../src/clock/index.ts";
import { createFakeModelServer } from "../src/models/index.ts";

const URL_BASE = "http://models.fake";

async function chat(server: ReturnType<typeof createFakeModelServer>, text: string, path?: string) {
  const response = await server.fetch(`${URL_BASE}${path ?? "/v1/chat/completions"}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: "@cf/meta/llama-3.1-8b-instruct",
      messages: [
        { role: "system", content: "You triage replies." },
        { role: "user", content: text },
      ],
    }),
  });
  return {
    status: response.status,
    body: (await response.json()) as {
      choices?: { message: { content: string } }[];
      usage?: { total_tokens: number };
      created?: number;
    },
  };
}

describe("fake model server", () => {
  it("answers OpenAI-compatible chat completions with usage and records the call", async () => {
    const clock = new FakeClock();
    const server = createFakeModelServer({ clock, defaultContent: "Hello." });
    const { status, body } = await chat(server, "Thanks, let's talk Tuesday");

    expect(status).toBe(200);
    expect(body.choices?.[0]?.message.content).toBe("Hello.");
    expect(body.usage?.total_tokens).toBeGreaterThan(0);
    expect(body.created).toBe(Math.floor(clock.now() / 1000));
    expect(server.calls).toEqual([
      expect.objectContaining({ kind: "chat", prompt: "Thanks, let's talk Tuesday" }),
    ]);
  });

  it("plays scripted replies by substring, pattern or predicate, once unless told otherwise", async () => {
    const server = createFakeModelServer();
    server.reply({ match: "Tuesday", content: { intent: "meeting_request", confidence: 0.9 } });
    server.reply({ match: /unsubscribe/i, content: "unsub", times: 2 });
    server.reply({ match: (request) => request.messages.length > 5, content: "long" });

    const meeting = await chat(server, "Can we meet Tuesday?");
    expect(JSON.parse(meeting.body.choices?.[0]?.message.content ?? "")).toEqual({
      intent: "meeting_request",
      confidence: 0.9,
    });
    expect((await chat(server, "Tuesday again")).body.choices?.[0]?.message.content).toBe(
      "Fake model reply.",
    );
    expect((await chat(server, "UNSUBSCRIBE me")).body.choices?.[0]?.message.content).toBe("unsub");
    expect((await chat(server, "unsubscribe")).body.choices?.[0]?.message.content).toBe("unsub");
    expect((await chat(server, "unsubscribe")).body.choices?.[0]?.message.content).toBe(
      "Fake model reply.",
    );
  });

  it("fails on request so retries can be tested, on the AI Gateway compat path too", async () => {
    const server = createFakeModelServer();
    server.reply({ content: "", status: 429 });
    expect((await chat(server, "hi", "/compat/chat/completions")).status).toBe(429);
    expect((await chat(server, "hi", "/compat/chat/completions")).status).toBe(200);

    const invalid = await server.fetch(`${URL_BASE}/v1/chat/completions`, {
      method: "POST",
      body: "{}",
    });
    expect(invalid.status).toBe(400);
    server.reset();
    expect(server.calls).toEqual([]);
  });

  it("returns deterministic unit-length embeddings", async () => {
    const server = createFakeModelServer({ dimensions: 8 });
    const embed = async (input: string | string[]) => {
      const response = await server.fetch(`${URL_BASE}/v1/embeddings`, {
        method: "POST",
        body: JSON.stringify({ model: "@cf/baai/bge-base-en-v1.5", input }),
      });
      return ((await response.json()) as { data: { embedding: number[] }[] }).data.map(
        (item) => item.embedding,
      );
    };

    const [a, b] = await embed(["alpha", "beta"]);
    const [again] = await embed("alpha");
    expect(a).toHaveLength(8);
    expect(again).toEqual(a);
    expect(b).not.toEqual(a);
    expect(Math.hypot(...(a ?? []))).toBeCloseTo(1);
    expect(server.calls.filter((call) => call.kind === "embeddings")).toHaveLength(3);
  });
});
