import { describe, expect, it } from "vitest";
import { modelLabelOf } from "./view.ts";

describe("a model's name on Results", () => {
  it("AC-F043-3 a model in its provider's manifest is named by its label", () => {
    expect(modelLabelOf("workers-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast")).toBe(
      "Workers AI, large",
    );
    expect(modelLabelOf("anthropic/claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
  });

  it("AC-F043-3 a model its provider does not list is named by the provider and the model id", () => {
    expect(modelLabelOf("openai/gpt-custom")).toBe("OpenAI, gpt-custom");
  });

  it("AC-F043-3 a provider no longer installed, or a key without a provider, is shown as stored", () => {
    expect(modelLabelOf("retired/model-1")).toBe("retired/model-1");
    expect(modelLabelOf("no-provider")).toBe("no-provider");
  });
});
