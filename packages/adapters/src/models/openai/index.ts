/** The OpenAI adapter: AI Gateway's compat endpoint with the provider's key. */
import type { ModelProvider } from "@ce/core/models";
import { throughGateway } from "../compat/gateway.ts";
import type { ModelProviderContext } from "../context.ts";
import { openAiManifest } from "./manifest.ts";

export { openAiManifest } from "./manifest.ts";

export function createOpenAiProvider(context: ModelProviderContext): ModelProvider {
  return throughGateway(openAiManifest, context);
}
