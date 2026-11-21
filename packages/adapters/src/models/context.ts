/**
 * What a model provider's factory is given: the model, the key (from the
 * vault, or none), the Worker's `fetch`, AI Gateway (the transport for
 * every HTTP provider) and the Worker's Workers AI binding when it has one.
 */
import { MODEL_CALL_TIMEOUT_SECONDS } from "@ce/core/constants";

/** The `AI` binding of a Worker (`env.AI`), as much of it as the Workers AI adapter uses. */
export interface WorkersAiBinding {
  run(
    model: string,
    inputs: Readonly<Record<string, unknown>>,
    options?: Readonly<Record<string, unknown>>,
  ): Promise<unknown>;
}

/** An AI Gateway on the instance's Cloudflare account. */
export interface AiGateway {
  readonly accountId: string;
  readonly gatewayId: string;
}

export type ModelFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface ModelProviderContext {
  readonly model: string;
  readonly key: string | null;
  readonly fetch: ModelFetch;
  readonly gateway: AiGateway | null;
  readonly binding: WorkersAiBinding | null;
}

export const AI_GATEWAY_ORIGIN = "https://gateway.ai.cloudflare.com";

/** AI Gateway's OpenAI-compatible endpoint (`/chat/completions`, `/embeddings` below it). */
export function gatewayCompatUrl(gateway: AiGateway): string {
  const account = encodeURIComponent(gateway.accountId);
  return `${AI_GATEWAY_ORIGIN}/v1/${account}/${encodeURIComponent(gateway.gatewayId)}/compat`;
}

const MS_PER_SECOND = 1000;

/** How long one call may take before it counts as unavailable. */
export const MODEL_CALL_TIMEOUT_MS = MODEL_CALL_TIMEOUT_SECONDS * MS_PER_SECOND;
