// T-032: the OpenAI adapter against the shared model contract suite, through
// AI Gateway's compat endpoint (the fake model server in its place).
import { describe, expect, it } from "vitest";
import { createFakeModelServer, fakeGatewayFetch as gatewayFetch } from "@ce/testing/models";
import { describeModelProviderContract } from "../contract/test/suite.ts";
import { createOpenAiProvider } from "./index.ts";

const gateway = { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" };

describeModelProviderContract({
  name: "OpenAI",
  embeds: true,
  seesStatus: true,
  build: (server) =>
    createOpenAiProvider({
      model: "gpt-4.1-mini",
      key: "fake-openai-key",
      fetch: gatewayFetch(server).fetch,
      gateway,
      binding: null,
    }),
});

describe("OpenAI through AI Gateway", () => {
  it("AC-F026-2 names the model openai/<model> and sends the provider's key", async () => {
    const server = createFakeModelServer();
    const transport = gatewayFetch(server);
    const provider = createOpenAiProvider({
      model: "gpt-4.1-mini",
      key: "fake-openai-key",
      fetch: transport.fetch,
      gateway,
      binding: null,
    });
    await provider.chat({ messages: [{ role: "user", content: "Hi" }], maxTokens: 50 });
    expect(server.calls[0]?.model).toBe("openai/gpt-4.1-mini");
    expect(server.calls[0]?.body).toMatchObject({ max_tokens: 50 });
    expect(transport.requests[0]?.authorization).toBe("Bearer fake-openai-key");
  });

  it("needs its key and a gateway before anything leaves the Worker", () => {
    const base = { model: "gpt-4.1-mini", fetch: gatewayFetch(createFakeModelServer()).fetch };
    expect(() => createOpenAiProvider({ ...base, key: null, gateway, binding: null })).toThrow(
      expect.objectContaining({ code: "model.key_missing" }),
    );
    expect(() =>
      createOpenAiProvider({ ...base, key: "fake-openai-key", gateway: null, binding: null }),
    ).toThrow(expect.objectContaining({ code: "model.not_configured" }));
  });
});
