/**
 * The model layer (F-026): profiles and their resolution order, provider
 * keys, spend caps and usage records, and the routes of Settings: models.
 * For the AI features that follow (triage T-033, drafting T-035, research
 * T-048 and the rest): build a context with `modelsContextFor(env)` and call
 * `createModelRunner(context).structured(call, input)` (or `chat`, `embed`)
 * with the task, the prompt version and the call's campaign, mailbox and
 * member; never call a provider directly (CL-AI-01). Quote untrusted text
 * with `quoteUntrusted` from `@ce/core/models` (CL-AI-04).
 */
export { modelsContextFor, type ModelsBindings, type ModelsContext } from "./context.ts";
export { DEFAULT_PROFILES } from "./defaults.ts";
export { modelRoutes, setModelsClock } from "./http/index.ts";
export { keyNameOf } from "./keys.ts";
export { modelNetwork, setModelNetwork, type ModelNetwork } from "./network.ts";
export {
  createModelRunner,
  type Answer,
  type Answered,
  type ModelCall,
  type ModelRunner,
} from "./run.ts";
export { modelGatewaySection, modelsSection } from "./settings.ts";
