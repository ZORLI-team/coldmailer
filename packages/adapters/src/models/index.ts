/**
 * `@ce/adapters/models` (F-026): the model provider registry, the installed
 * adapters (Workers AI, OpenAI, Anthropic) and what their factories are
 * given. Every outside model call happens in this folder.
 */
export {
  AI_GATEWAY_ORIGIN,
  gatewayCompatUrl,
  MODEL_CALL_TIMEOUT_MS,
  type AiGateway,
  type ModelFetch,
  type ModelProviderContext,
  type WorkersAiBinding,
} from "./context.ts";
export {
  catalogEntryOf,
  MODEL_KEY_NEEDS,
  modelProviderManifestSchema,
  type ModelCatalogEntry,
  type ModelKeyNeed,
  type ModelProviderFactory,
  type ModelProviderManifest,
} from "./manifest.ts";
export {
  createModelProviderRegistry,
  modelProviders,
  registerModelProvider,
  type ModelProviderRegistry,
} from "./registry.ts";
export {
  WORKERS_AI_EMBEDDINGS,
  WORKERS_AI_LARGE,
  WORKERS_AI_SMALL,
  workersAiManifest,
} from "./workers-ai/index.ts";
export { openAiManifest } from "./openai/index.ts";
export { anthropicManifest } from "./anthropic/index.ts";
