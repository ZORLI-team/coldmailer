// T-032: the Workers AI adapter against the shared model contract suite,
// through its two transports: the Worker's AI binding (over the fake model
// server) and AI Gateway's compat endpoint (the fake in place of the gateway).
import { describe, expect, it } from "vitest";
import {
  createFakeModelServer,
  fakeWorkersAiBinding,
  fakeGatewayFetch as gatewayFetch,
} from "@ce/testing/models";
import { describeModelProviderContract } from "../contract/test/suite.ts";
import { AI_GATEWAY_ORIGIN } from "../context.ts";
import { createWorkersAiProvider, WORKERS_AI_EMBEDDINGS, WORKERS_AI_SMALL } from "./index.ts";

const gateway = { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" };

describeModelProviderContract({
  name: "Workers AI (binding)",
  embeds: true,
  seesStatus: false,
  build: (server) =>
    createWorkersAiProvider({
      model: WORKERS_AI_SMALL,
      key: null,
      fetch: () => Promise.reject(new Error("the binding needs no fetch")),
      gateway: null,
      binding: fakeWorkersAiBinding(server),
    }),
});

describeModelProviderContract({
  name: "Workers AI (AI Gateway)",
  embeds: true,
  seesStatus: true,
  build: (server) =>
    createWorkersAiProvider({
      model: WORKERS_AI_SMALL,
      key: "fake-cloudflare-token",
      fetch: gatewayFetch(server).fetch,
      gateway,
      binding: null,
    }),
});

describe("Workers AI transports", () => {
  it("AC-F026-2 the binding is logged by the instance's AI Gateway when one is named", async () => {
    const server = createFakeModelServer();
    const binding = fakeWorkersAiBinding(server);
    const provider = createWorkersAiProvider({
      model: WORKERS_AI_EMBEDDINGS,
      key: null,
      fetch: () => Promise.reject(new Error("unused")),
      gateway,
      binding,
    });
    await provider.embed?.({ texts: ["hello"] });
    expect(binding.options).toEqual([{ gateway: { id: "coldmailer" } }]);
    expect(server.calls[0]?.model).toBe(WORKERS_AI_EMBEDDINGS);
  });

  it("AC-F026-2 without a binding it calls AI Gateway's compat endpoint as workers-ai/<model> with the key", async () => {
    const server = createFakeModelServer();
    const transport = gatewayFetch(server);
    const provider = createWorkersAiProvider({
      model: WORKERS_AI_SMALL,
      key: "fake-cloudflare-token",
      fetch: transport.fetch,
      gateway,
      binding: null,
    });
    await provider.chat({ messages: [{ role: "user", content: "Hello" }] });
    expect(transport.requests).toEqual([
      {
        url: `${AI_GATEWAY_ORIGIN}/v1/${gateway.accountId}/coldmailer/compat/chat/completions`,
        authorization: "Bearer fake-cloudflare-token",
      },
    ]);
    expect(server.calls[0]?.model).toBe(`workers-ai/${WORKERS_AI_SMALL}`);
  });

  it("without a binding or a gateway it is model.not_configured; nothing leaves the Worker", () => {
    expect(() =>
      createWorkersAiProvider({
        model: WORKERS_AI_SMALL,
        key: null,
        fetch: () => Promise.reject(new Error("unused")),
        gateway: null,
        binding: null,
      }),
    ).toThrow(expect.objectContaining({ code: "model.not_configured" }));
  });
});
