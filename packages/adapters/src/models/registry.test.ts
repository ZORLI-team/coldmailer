// T-032: the model provider registry (AC-F026-2): a provider is a manifest
// and a factory, registered with one line; nothing else changes.
import { describe, expect, it } from "vitest";
import { AppError } from "@ce/core/errors";
import { createFakeModelServer, fakeGatewayFetch as gatewayFetch } from "@ce/testing/models";
import { throughGateway } from "./compat/gateway.ts";
import { catalogEntryOf, type ModelProviderManifest } from "./manifest.ts";
import { createModelProviderRegistry, modelProviders } from "./registry.ts";

const mistral: ModelProviderManifest = {
  id: "mistral",
  name: "Mistral",
  capabilities: ["chat", "structured"],
  key: "required",
  gateway: "mistral",
  models: [
    {
      id: "mistral-small-latest",
      label: "Mistral, small",
      capabilities: ["chat", "structured"],
      pricing: null,
    },
  ],
};

describe("model provider registry", () => {
  it("AC-F026-2 installs Workers AI, OpenAI and Anthropic, each from its manifest", () => {
    expect(modelProviders.list().map((manifest) => manifest.id)).toEqual([
      "workers-ai",
      "openai",
      "anthropic",
    ]);
    expect(modelProviders.capabilitiesOf("anthropic")).toEqual(["chat", "structured", "tools"]);
    expect(modelProviders.capabilitiesOf("gone")).toBeNull();
    expect(modelProviders.find("openai")?.key).toBe("required");
  });

  it("AC-F026-2 a new provider is one manifest and one factory, then built like any other", async () => {
    const registry = createModelProviderRegistry();
    const remove = registry.register(mistral, (context) => throughGateway(mistral, context));
    const server = createFakeModelServer({ defaultContent: "Bonjour." });
    const provider = registry.create("mistral", {
      model: "mistral-small-latest",
      key: "fake-mistral-key",
      fetch: gatewayFetch(server).fetch,
      gateway: { accountId: "0123456789abcdef0123456789abcdef", gatewayId: "coldmailer" },
      binding: null,
    });
    expect((await provider.chat({ messages: [{ role: "user", content: "Salut" }] })).text).toBe(
      "Bonjour.",
    );
    expect(server.calls[0]?.model).toBe("mistral/mistral-small-latest");
    expect(catalogEntryOf(mistral, "mistral-small-latest")?.label).toBe("Mistral, small");
    expect(catalogEntryOf(mistral, "other")).toBeNull();
    remove();
    expect(registry.find("mistral")).toBeNull();
  });

  it("refuses a malformed manifest, an id registered twice and an unknown provider", () => {
    const registry = createModelProviderRegistry();
    const factory = () => {
      throw new Error("unused");
    };
    registry.register(mistral, factory);
    expect(() => registry.register(mistral, factory)).toThrow(AppError);
    const claimsEmbed = {
      ...mistral,
      id: "other",
      models: [{ ...mistral.models[0], capabilities: ["embed"] }],
    } as ModelProviderManifest;
    expect(() => registry.register(claimsEmbed, factory)).toThrow(AppError);
    expect(() => registry.register({ ...mistral, id: "Bad Id" }, factory)).toThrow(AppError);
    expect(() =>
      registry.create("gone", {
        model: "x",
        key: null,
        fetch: () => Promise.reject(new Error("unused")),
        gateway: null,
        binding: null,
      }),
    ).toThrow(expect.objectContaining({ code: "model.unknown_provider" }));
  });
});
