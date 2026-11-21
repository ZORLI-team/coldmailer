/** The `models` settings value read for its form: allowed providers, members' choices, the cap as text. */
import type { ModelProvider } from "../queries.ts";

export interface Rules {
  readonly allowed: readonly string[];
  readonly membersMayChoose: boolean;
  /** The cap in US dollars as typed; empty for no cap. */
  readonly cap: string;
}

export function readRules(
  value: Record<string, unknown>,
  providers: readonly ModelProvider[],
): Rules {
  const allowed = value["allowedProviders"];
  const cap = value["monthlySpendCapUsd"];
  return {
    allowed: Array.isArray(allowed)
      ? allowed.filter((id): id is string => typeof id === "string")
      : providers.map((provider) => provider.id),
    membersMayChoose: value["membersMayChoose"] !== false,
    cap: typeof cap === "number" ? String(cap) : "",
  };
}
