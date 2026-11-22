/**
 * Anthropic, through AI Gateway with the workspace's or the instance's own
 * key. It has no embeddings. Prices are Anthropic's published estimates per
 * million tokens.
 */
import type { ModelProviderManifest } from "../manifest.ts";

export const anthropicManifest: ModelProviderManifest = {
  id: "anthropic",
  name: "Anthropic",
  capabilities: ["chat", "structured", "tools"],
  key: "required",
  gateway: "anthropic",
  models: [
    {
      id: "claude-haiku-4-5",
      label: "Claude, Haiku",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 1, outputUsdPerMillion: 5 },
    },
    {
      id: "claude-sonnet-4-5",
      label: "Claude, Sonnet",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 3, outputUsdPerMillion: 15 },
    },
  ],
};
