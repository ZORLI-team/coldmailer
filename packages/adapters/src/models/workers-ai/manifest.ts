/**
 * Workers AI (decision D-010): the default provider. Prices are Cloudflare's
 * published estimates per million tokens, for the usage estimate only.
 */
import type { ModelProviderManifest } from "../manifest.ts";

export const WORKERS_AI_SMALL = "@cf/meta/llama-3.1-8b-instruct-fast";
export const WORKERS_AI_LARGE = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const WORKERS_AI_EMBEDDINGS = "@cf/baai/bge-base-en-v1.5";

export const workersAiManifest: ModelProviderManifest = {
  id: "workers-ai",
  name: "Workers AI",
  capabilities: ["chat", "structured", "embed"],
  key: "optional",
  gateway: "workers-ai",
  models: [
    {
      id: WORKERS_AI_SMALL,
      label: "Workers AI, small",
      capabilities: ["chat", "structured"],
      pricing: { inputUsdPerMillion: 0.045, outputUsdPerMillion: 0.384 },
    },
    {
      id: WORKERS_AI_LARGE,
      label: "Workers AI, large",
      capabilities: ["chat", "structured"],
      pricing: { inputUsdPerMillion: 0.293, outputUsdPerMillion: 2.253 },
    },
    {
      id: WORKERS_AI_EMBEDDINGS,
      label: "Workers AI, embeddings",
      capabilities: ["embed"],
      pricing: { inputUsdPerMillion: 0.067, outputUsdPerMillion: 0 },
    },
  ],
};
