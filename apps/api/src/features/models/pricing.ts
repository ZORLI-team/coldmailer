/**
 * The price a call is costed at against the workspace's spend cap (CR-139):
 * the profile's own price, else the catalog's for the model, else the
 * provider's dearest catalog price, so a model nobody priced is never free.
 * With none of those, a workspace with a cap refuses the call rather than
 * spend without counting.
 */
import { catalogEntryOf, type ModelProviderManifest } from "@ce/adapters/models";
import { AppError } from "@ce/core/errors";
import { MODEL_ERRORS, type ModelPricing, type ModelProfile } from "@ce/core/models";

function dearest(manifest: ModelProviderManifest): ModelPricing | null {
  let best: ModelPricing | null = null;
  for (const { pricing } of manifest.models) {
    if (pricing === null) continue;
    const total = pricing.inputUsdPerMillion + pricing.outputUsdPerMillion;
    if (best === null || total > best.inputUsdPerMillion + best.outputUsdPerMillion) best = pricing;
  }
  return best;
}

export function pricingFor(
  profile: Pick<ModelProfile, "pricing" | "model" | "provider">,
  manifest: ModelProviderManifest | null,
  capped: boolean,
): ModelPricing | null {
  const pricing =
    profile.pricing ??
    (manifest === null
      ? null
      : (catalogEntryOf(manifest, profile.model)?.pricing ?? dearest(manifest)));
  if (pricing !== null || !capped) return pricing;
  throw new AppError(MODEL_ERRORS.spendCapReached, {
    message: "This model has no price, so the workspace's AI spend cap cannot count it.",
    details: { reason: "unpriced_model", provider: profile.provider, model: profile.model },
  });
}
