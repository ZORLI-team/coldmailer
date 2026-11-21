/**
 * What a model provider adapter declares (AC-F026-2): its id, a name for the
 * settings screen, what its models can do, whether it needs a key, its name
 * on AI Gateway's OpenAI-compatible endpoint, and a catalog of suggested
 * models with estimated prices. Adding a provider is a folder with this
 * manifest and a factory, registered with one line in `registry.ts`.
 */
import type { ModelCapability, ModelPricing, ModelProvider } from "@ce/core/models";
import { MODEL_CAPABILITIES, modelPricingSchema, PROVIDER_ID_PATTERN } from "@ce/core/models";
import { z } from "zod";
import type { ModelProviderContext } from "./context.ts";

/** `none`: never a key; `optional`: a key only for some transports; `required`: always. */
export const MODEL_KEY_NEEDS = Object.freeze(["none", "optional", "required"] as const);
export type ModelKeyNeed = (typeof MODEL_KEY_NEEDS)[number];

export interface ModelCatalogEntry {
  /** The model id as the provider names it. */
  readonly id: string;
  /** A short name for the settings screen, such as "Workers AI, small". */
  readonly label: string;
  readonly capabilities: readonly ModelCapability[];
  /** Estimated prices, or null when unknown. */
  readonly pricing: ModelPricing | null;
}

export interface ModelProviderManifest {
  readonly id: string;
  readonly name: string;
  readonly capabilities: readonly ModelCapability[];
  readonly key: ModelKeyNeed;
  /** The provider's name on AI Gateway's OpenAI-compatible endpoint (`<gateway>/<model>`). */
  readonly gateway: string;
  readonly models: readonly ModelCatalogEntry[];
}

export type ModelProviderFactory = (context: ModelProviderContext) => ModelProvider;

const capabilities = z.array(z.enum(MODEL_CAPABILITIES)).min(1);

export const modelProviderManifestSchema = z
  .strictObject({
    id: z.string().regex(PROVIDER_ID_PATTERN),
    name: z.string().min(1),
    capabilities,
    key: z.enum(MODEL_KEY_NEEDS),
    gateway: z.string().regex(/^[a-z][a-z0-9-]*$/),
    models: z.array(
      z.strictObject({
        id: z.string().min(1),
        label: z.string().min(1),
        capabilities,
        pricing: modelPricingSchema.nullable(),
      }),
    ),
  })
  .refine(
    (manifest) =>
      manifest.models.every((model) =>
        model.capabilities.every((capability) => manifest.capabilities.includes(capability)),
      ),
    { message: "A catalog model claims a capability its provider lacks.", path: ["models"] },
  );

/** The catalog entry for `model`, if the provider lists it. */
export function catalogEntryOf(
  manifest: ModelProviderManifest,
  model: string,
): ModelCatalogEntry | null {
  return manifest.models.find((entry) => entry.id === model) ?? null;
}
