/**
 * The built-in default (decision D-010): with no profile stored anywhere, a
 * task runs on Workers AI, the small model for chat and structured output
 * and the embeddings model for embeddings. They come after the instance's
 * own profiles in the resolution order.
 */
import type { ModelProfile } from "@ce/core/models";
import { WORKERS_AI_EMBEDDINGS, WORKERS_AI_SMALL } from "@ce/adapters/models";

const base = {
  level: "instance",
  scopeId: null,
  task: null,
  provider: "workers-ai",
  keySource: "platform",
  temperature: null,
  maxTokens: null,
  pricing: null,
} as const;

export const DEFAULT_PROFILES: readonly ModelProfile[] = Object.freeze([
  { ...base, model: WORKERS_AI_SMALL, capabilities: ["chat", "structured"] },
  { ...base, model: WORKERS_AI_EMBEDDINGS, capabilities: ["embed"] },
]);

export function isDefaultProfile(profile: ModelProfile): boolean {
  return DEFAULT_PROFILES.includes(profile);
}
