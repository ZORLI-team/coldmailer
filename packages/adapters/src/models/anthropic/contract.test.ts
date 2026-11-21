// T-032: the Anthropic adapter against the shared model contract suite,
// through AI Gateway's compat endpoint (the fake model server in its place).
import { describe, expect, it } from "vitest";
import { createFakeModelServer, fakeGatewayFetch as gatewayFetch } from "@ce/testing/models";
import { describeModelProviderContract } from "../contract/test/suite.ts";
import { createAnthropicProvider } from "./index.ts";

const gateway = { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" };

describeModelProviderContract({
  name: "Anthropic",
  embeds: false,
  seesStatus: true,
  build: (server) =>
    createAnthropicProvider({
      model: "claude-haiku-4-5",
      key: "fake-anthropic-key",
      fetch: gatewayFetch(server).fetch,
      gateway,
      binding: null,
    }),
});

describe("Anthropic through AI Gateway", () => {
  it("AC-F026-2 names the model anthropic/<model>", async () => {
    const server = createFakeModelServer();
    const provider = createAnthropicProvider({
      model: "claude-haiku-4-5",
      key: "fake-anthropic-key",
      fetch: gatewayFetch(server).fetch,
      gateway,
      binding: null,
    });
    await provider.chat({ messages: [{ role: "user", content: "Hi" }], temperature: 0 });
    expect(server.calls[0]?.model).toBe("anthropic/claude-haiku-4-5");
    expect(server.calls[0]?.body).toMatchObject({ temperature: 0 });
  });
});
