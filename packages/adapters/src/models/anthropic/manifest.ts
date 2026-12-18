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
  // Current models first (CR-139): claude-sonnet-4-5 is retired. Haiku 4.5
  // stays for workspaces that chose it.
  models: [
    {
      id: "claude-haiku-5-5",
      label: "Claude Haiku 5.5",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.5 },
    },
    {
      id: "claude-sonnet-5-5",
      label: "Claude Sonnet 5.5",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 2, outputUsdPerMillion: 10 },
    },
    {
      id: "claude-opus-5-5",
      label: "Claude Opus 5.5",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 4, outputUsdPerMillion: 20 },
    },
    {
      id: "claude-haiku-4-5",
      label: "Claude Haiku 4.5",
      capabilities: ["chat", "structured", "tools"],
      pricing: { inputUsdPerMillion: 1, outputUsdPerMillion: 5 },
    },
  ],
};
