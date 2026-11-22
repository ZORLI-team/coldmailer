/** The Anthropic adapter: AI Gateway's compat endpoint with the provider's key. */
import type { ModelProvider } from "@ce/core/models";
import { throughGateway } from "../compat/gateway.ts";
import type { ModelProviderContext } from "../context.ts";
import { anthropicManifest } from "./manifest.ts";

export { anthropicManifest } from "./manifest.ts";

export function createAnthropicProvider(context: ModelProviderContext): ModelProvider {
  return throughGateway(anthropicManifest, context);
}
