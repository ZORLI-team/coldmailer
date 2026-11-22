/**
 * `@ce/core/models` (F-026): the `ModelProvider` interface, model profiles
 * and their resolution order, cost estimates and spend caps, the model
 * error codes and the quoting of untrusted text. Pure: adapters live in
 * `@ce/adapters/models`, the runner in `apps/api/src/features/models/`.
 */
export {
  estimateCostMicros,
  MICRO_USD_PER_USD,
  spendPeriodOf,
  spendStatus,
  type SpendStatus,
} from "./cost.ts";
export { MODEL_ERRORS } from "./errors.ts";
export {
  MEMBER_CHOICE_LEVELS,
  MODEL_KEY_SOURCES,
  MODEL_LEVELS,
  MODEL_TASKS,
  modelChoiceSchema,
  modelPricingSchema,
  PROVIDER_ID_PATTERN,
  SCOPED_MODEL_LEVELS,
  scopeIdFor,
  slotOf,
  STORED_MODEL_LEVELS,
  TASK_NEEDS,
  type ModelChoice,
  type ModelChoiceInput,
  type ModelKeySource,
  type ModelLevel,
  type ModelProfile,
  type ModelScope,
  type ModelTask,
  type StoredModelLevel,
} from "./profile.ts";
export {
  MODEL_CAPABILITIES,
  type ChatInput,
  type ChatOutput,
  type EmbedInput,
  type EmbedOutput,
  type JsonSchema,
  type ModelCapability,
  type ModelMessage,
  type ModelPricing,
  type ModelProvider,
  type ModelRole,
  type ModelTokens,
  type StructuredInput,
  type StructuredOutput,
} from "./provider.ts";
export { quoteUntrusted, UNTRUSTED_TEXT_RULE } from "./quote.ts";
export {
  resolveProfile,
  type MemberRules,
  type ProviderCapabilities,
  type Resolution,
  type ResolutionCall,
  type SkipReason,
  type Skipped,
} from "./resolve.ts";
