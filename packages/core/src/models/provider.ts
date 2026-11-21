/**
 * The `ModelProvider` interface (docs/ARCHITECTURE.md, Models): every model
 * is reached through `chat`, `structured` and the optional `embed`, whatever
 * provider serves it. Adapters in `@ce/adapters` implement it; features call
 * it only through the API's model runner, which resolves the profile, checks
 * spend and records usage (F-026).
 */

/** What a model can do. A profile that lacks a capability a task needs is skipped. */
export const MODEL_CAPABILITIES = Object.freeze(["chat", "structured", "embed", "tools"] as const);
export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];

export type ModelRole = "system" | "user" | "assistant";

export interface ModelMessage {
  readonly role: ModelRole;
  readonly content: string;
}

export interface ModelTokens {
  readonly input: number;
  readonly output: number;
}

export interface ChatInput {
  readonly messages: readonly ModelMessage[];
  readonly temperature?: number | undefined;
  readonly maxTokens?: number | undefined;
}

export interface ChatOutput {
  readonly text: string;
  readonly tokens: ModelTokens;
  /** The model that answered, as the provider names it. */
  readonly model: string;
}

/** A JSON Schema object (from `z.toJSONSchema`), sent so the provider answers in that shape. */
export type JsonSchema = Readonly<Record<string, unknown>>;

export interface StructuredInput extends ChatInput {
  /** A short snake_case name for the shape, such as `triage_result`. */
  readonly schemaName: string;
  readonly schema: JsonSchema;
}

export interface StructuredOutput {
  /** The answer read as JSON; the caller validates it with its zod schema (CL-AI-03). */
  readonly value: unknown;
  readonly tokens: ModelTokens;
  readonly model: string;
}

export interface EmbedInput {
  readonly texts: readonly string[];
}

export interface EmbedOutput {
  readonly vectors: readonly (readonly number[])[];
  readonly tokens: ModelTokens;
  readonly model: string;
}

export interface ModelProvider {
  /** The provider's id, such as `workers-ai`. */
  readonly provider: string;
  /** The model it calls. */
  readonly model: string;
  chat(input: ChatInput): Promise<ChatOutput>;
  /** Answers JSON in the schema's shape; text that is not JSON is `model.invalid_output`. */
  structured(input: StructuredInput): Promise<StructuredOutput>;
  embed?(input: EmbedInput): Promise<EmbedOutput>;
}

/** Estimated prices in US dollars per million tokens. */
export interface ModelPricing {
  readonly inputUsdPerMillion: number;
  readonly outputUsdPerMillion: number;
}
