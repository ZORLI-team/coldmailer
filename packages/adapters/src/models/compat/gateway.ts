/**
 * The AI Gateway transport (docs/ARCHITECTURE.md, Models): an HTTP provider
 * is called through the instance's gateway, on its OpenAI-compatible
 * endpoint, with the model named `<provider>/<model>` and the provider's own
 * key. Without a gateway, or without a key the provider needs, the call is
 * refused before anything leaves the Worker.
 */
import { AppError } from "@ce/core/errors";
import type { ModelProvider } from "@ce/core/models";
import { MODEL_ERRORS } from "@ce/core/models";
import { gatewayCompatUrl, type ModelProviderContext } from "../context.ts";
import type { ModelProviderManifest } from "../manifest.ts";
import { compatProvider } from "./client.ts";

export function throughGateway(
  manifest: ModelProviderManifest,
  context: ModelProviderContext,
): ModelProvider {
  if (context.gateway === null)
    throw new AppError(MODEL_ERRORS.notConfigured, {
      details: { provider: manifest.id, missing: "gateway" },
    });
  if (context.key === null && manifest.key !== "none")
    throw new AppError(MODEL_ERRORS.keyMissing, { details: { provider: manifest.id } });
  return compatProvider({
    provider: manifest.id,
    url: gatewayCompatUrl(context.gateway),
    requestModel: `${manifest.gateway}/${context.model}`,
    model: context.model,
    key: context.key,
    fetch: context.fetch,
    embeds: manifest.capabilities.includes("embed"),
  });
}
