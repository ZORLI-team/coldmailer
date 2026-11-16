/**
 * The Workers AI adapter: through the Worker's `AI` binding when it has one
 * (no key needed), otherwise through AI Gateway's compat endpoint with a
 * Cloudflare API token saved as the provider's key.
 */
import type { ModelProvider } from "@ce/core/models";
import { throughGateway } from "../compat/gateway.ts";
import type { ModelProviderContext } from "../context.ts";
import { bindingProvider } from "./binding.ts";
import { workersAiManifest } from "./manifest.ts";

export {
  WORKERS_AI_EMBEDDINGS,
  WORKERS_AI_LARGE,
  WORKERS_AI_SMALL,
  workersAiManifest,
} from "./manifest.ts";

export function createWorkersAiProvider(context: ModelProviderContext): ModelProvider {
  if (context.binding !== null)
    return bindingProvider({
      binding: context.binding,
      model: context.model,
      gateway: context.gateway,
    });
  return throughGateway(workersAiManifest, context);
}
