/**
 * OpenAI, through AI Gateway with the workspace's or the instance's own key.
 * Prices are OpenAI's published estimates per million tokens.
 */
import type { ModelProviderManifest } from "../manifest.ts";

export const openAiManifest: ModelProviderManifest = {
  id: "openai",
  name: "OpenAI",
  capabilities: ["chat", "structured", "embed", "tools"],
  key: "required",
  gateway: "openai",
  models: [
    {
      id: "gpt-4.1-mini",
      label: "OpenAI, GPT-4.1 mini",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 0.4, outputUsdPerMillion: 1.6 },
    },
    {
      id: "gpt-4.1",
      label: "OpenAI, GPT-4.1",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 2, outputUsdPerMillion: 8 },
    },
    {
      id: "text-embedding-3-small",
      label: "OpenAI, embeddings",
      capabilities: ["embed"],
      pricing: { inputUsdPerMillion: 0.02, outputUsdPerMillion: 0 },
    },
  ],
};
