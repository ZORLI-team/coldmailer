/**
 * How model calls leave the Worker: its `fetch` (to AI Gateway) and its
 * Workers AI binding, `env.AI`, when the Worker has one. Only the adapters
 * in `@ce/adapters/models` use them. The Workers tests put the fake model
 * server from `@ce/testing` in their place, so no test reaches Cloudflare
 * or a model provider.
 */
import type { ModelFetch, WorkersAiBinding } from "@ce/adapters/models";

export interface ModelNetwork {
  readonly fetch: ModelFetch;
  /** The Worker's `AI` binding, read from its bindings, or null without one. */
  binding(env: object): WorkersAiBinding | null;
}

function isBinding(value: unknown): value is WorkersAiBinding {
  return (
    typeof value === "object" && value !== null && "run" in value && typeof value.run === "function"
  );
}

const WORKER_NETWORK: ModelNetwork = Object.freeze({
  fetch: (input: string, init: RequestInit) => fetch(input, init),
  binding: (env: object) => {
    const candidate: unknown = (env as { AI?: unknown }).AI;
    return isBinding(candidate) ? candidate : null;
  },
});

let current: ModelNetwork = WORKER_NETWORK;

export function modelNetwork(): ModelNetwork {
  return current;
}

/** Replaces the network; answers the previous one. Tests only. */
export function setModelNetwork(next: ModelNetwork): ModelNetwork {
  const previous = current;
  current = next;
  return previous;
}
