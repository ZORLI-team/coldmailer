/**
 * The model provider registry (docs/ARCHITECTURE.md, Extension points): a
 * provider plugs in with one `registerModelProvider(manifest, factory)` line
 * at the bottom of this file (AC-F026-2). The API builds every provider
 * through `modelProviders.create`, which reads nothing but the manifest and
 * the context, so a new provider needs no other change.
 */
import { AppError } from "@ce/core/errors";
import type { ModelCapability, ModelProvider } from "@ce/core/models";
import { MODEL_ERRORS } from "@ce/core/models";
import { describeIssues } from "@ce/core/validation";
import { anthropicManifest, createAnthropicProvider } from "./anthropic/index.ts";
import type { ModelProviderContext } from "./context.ts";
import {
  modelProviderManifestSchema,
  type ModelProviderFactory,
  type ModelProviderManifest,
} from "./manifest.ts";
import { createOpenAiProvider, openAiManifest } from "./openai/index.ts";
import { createWorkersAiProvider, workersAiManifest } from "./workers-ai/index.ts";

interface Entry {
  readonly manifest: ModelProviderManifest;
  readonly factory: ModelProviderFactory;
}

export interface ModelProviderRegistry {
  /** Adds a provider; answers a function that removes it again (for tests). */
  register(manifest: ModelProviderManifest, factory: ModelProviderFactory): () => void;
  /** The installed providers' manifests, in registration order. */
  list(): readonly ModelProviderManifest[];
  find(id: string): ModelProviderManifest | null;
  /** What the installed provider `id` can do, or null when none is installed. */
  capabilitiesOf(id: string): readonly ModelCapability[] | null;
  /** Builds provider `id` for one call; 422 `model.unknown_provider` when none is installed. */
  create(id: string, context: ModelProviderContext): ModelProvider;
}

export function createModelProviderRegistry(): ModelProviderRegistry {
  const entries = new Map<string, Entry>();
  return Object.freeze({
    register(manifest: ModelProviderManifest, factory: ModelProviderFactory) {
      const parsed = modelProviderManifestSchema.safeParse(manifest);
      if (!parsed.success || entries.has(manifest.id))
        throw new AppError(MODEL_ERRORS.invalidProfile, {
          message: "A model provider's manifest is malformed, or its id is registered twice.",
          details: {
            provider: manifest.id,
            issues: parsed.success ? ["registered twice"] : describeIssues(parsed.error),
          },
        });
      const entry: Entry = { manifest: Object.freeze({ ...manifest }), factory };
      entries.set(manifest.id, entry);
      return () => {
        if (entries.get(manifest.id) === entry) entries.delete(manifest.id);
      };
    },
    list: () => [...entries.values()].map((entry) => entry.manifest),
    find: (id: string) => entries.get(id)?.manifest ?? null,
    capabilitiesOf: (id: string) => entries.get(id)?.manifest.capabilities ?? null,
    create(id: string, context: ModelProviderContext) {
      const entry = entries.get(id);
      if (entry === undefined)
        throw new AppError(MODEL_ERRORS.unknownProvider, { details: { provider: id } });
      return entry.factory(context);
    },
  });
}

/** The providers the API uses. */
export const modelProviders = createModelProviderRegistry();

/** Adds a provider to the API's registry. */
export const registerModelProvider: ModelProviderRegistry["register"] = (manifest, factory) =>
  modelProviders.register(manifest, factory);

// Installed model providers, one line each (T-032).
registerModelProvider(workersAiManifest, createWorkersAiProvider);
registerModelProvider(openAiManifest, createOpenAiProvider);
registerModelProvider(anthropicManifest, createAnthropicProvider);
