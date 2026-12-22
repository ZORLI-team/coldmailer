/** How a provider app reads in the table: its summary line, status chip and failures. */
import type { StatusChipProps } from "@ce/ui";
import { paw } from "./messages.ts";
import type { ProviderApp } from "../queries.ts";

type Tone = NonNullable<StatusChipProps["tone"]>;

const TONES: Record<ProviderApp["health"]["status"], Tone> = {
  active: "positive",
  testing: "caution",
  broken: "critical",
  disabled: "neutral",
  unsupported: "neutral",
};

export function providerName(app: Pick<ProviderApp, "provider">): string {
  return paw(`providerApps.provider.${app.provider}`);
}

/** "Google, Internal, secret ending 4f2a". */
export function summaryOf(app: ProviderApp): string {
  const values = {
    provider: providerName(app),
    audience: paw(`providerApps.audience.${app.audience}`),
    last4: app.secretMasked.slice(-4),
  };
  return paw(
    app.secretMasked === "" ? "providerApps.summaryNoSecret" : "providerApps.summary",
    values,
  );
}

export function statusOf(app: ProviderApp): { label: string; tone: Tone } {
  const { status } = app.health;
  return { label: paw(`providerApps.status.${status}`), tone: TONES[status] };
}

export function failuresOf(app: ProviderApp): string {
  const count = app.health.refreshFailures;
  if (count === 0) return paw("providerApps.failures.none");
  return count === 1
    ? paw("providerApps.failures.one")
    : paw("providerApps.failures.some", { count });
}
