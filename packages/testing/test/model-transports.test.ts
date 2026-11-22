// T-032: the fake Workers AI binding and the fake AI Gateway over the fake
// model server, as the model adapters' tests and the API's use them.
import { describe, expect, it } from "vitest";
import {
  createFakeModelServer,
  fakeGatewayFetch,
  fakeWorkersAiBinding,
  FAKE_GATEWAY_ORIGIN,
} from "../src/models/index.ts";

describe("fake model transports", () => {
  it("the binding answers in Workers AI's shape and records the options of each run", async () => {
    const server = createFakeModelServer();
    const binding = fakeWorkersAiBinding(server);
    server.reply({ content: { intent: "question" } });
    const structured = await binding.run(
      "@cf/meta/llama-3.1-8b-instruct-fast",
      { messages: [{ role: "user", content: "Hi" }], response_format: { type: "json_schema" } },
      { gateway: { id: "coldmailer" } },
    );
    expect(structured).toMatchObject({ response: { intent: "question" } });
    const embedded = await binding.run("@cf/baai/bge-base-en-v1.5", { text: ["a", "b"] });
    expect(embedded).toMatchObject({ shape: [2] });
    expect(binding.options).toEqual([{ gateway: { id: "coldmailer" } }, undefined]);
    server.reply({ content: "", status: 500 });
    await expect(
      binding.run("@cf/x", { messages: [{ role: "user", content: "Hi" }] }),
    ).rejects.toThrow("500");
  });

  it("the gateway fetch answers only AI Gateway's address, recording URL and authorization", async () => {
    const server = createFakeModelServer({ defaultContent: "Hello." });
    const gateway = fakeGatewayFetch(server);
    const ok = await gateway.fetch(`${FAKE_GATEWAY_ORIGIN}/v1/acct/gw/compat/chat/completions`, {
      method: "POST",
      headers: { authorization: "Bearer fake" },
      body: JSON.stringify({ model: "openai/x", messages: [{ role: "user", content: "Hi" }] }),
    });
    expect(ok.status).toBe(200);
    const elsewhere = await gateway.fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
    });
    expect(elsewhere.status).toBe(404);
    expect(gateway.requests.map((request) => request.authorization)).toEqual(["Bearer fake", null]);
  });
});
