import { describe, expect, it } from "vitest";
import { modelLabelOf } from "./view.ts";

describe("who wrote it, on Results", () => {
  it("CR-186 an agent is named as it named itself, and a person's work says so", () => {
    expect(modelLabelOf("agent/Claude")).toBe("Claude");
    expect(modelLabelOf("agent/person")).toBe("A person");
    expect(modelLabelOf("person/manual")).toBe("A person");
  });

  it("AC-F043-3 a draft from before is named by its model's id", () => {
    expect(modelLabelOf("openai/gpt-custom")).toBe("gpt-custom");
    expect(modelLabelOf("workers-ai/@cf/meta/llama-3.1-8b-instruct")).toBe(
      "@cf/meta/llama-3.1-8b-instruct",
    );
  });

  it("AC-F043-3 a key without a provider is shown as stored", () => {
    expect(modelLabelOf("no-provider")).toBe("no-provider");
  });
});
